import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import pg from "pg";
import EmbeddedPostgres from "./helpers/embedded-postgres.mjs";
import { respondToCommerceCommand } from "../gateway/dist/commands.js";

let server, pool;
const guild = "100000000000000001";
const buyer = "200000000000000001";
const referrer = "300000000000000001";
const origin = "https://checkout.example.test";

before(async () => {
  const probe = createServer();
  await new Promise((r) => probe.listen(0, "127.0.0.1", r));
  const port = probe.address().port;
  await new Promise((r) => probe.close(r));
  server = new EmbeddedPostgres({
    databaseDir: await mkdtemp(join(tmpdir(), "ei-cipher-")),
    port,
    user: "postgres",
    password: "isolated-test-only",
    persistent: false,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: () => {},
    onError: () => {},
  });
  await server.initialise();
  await server.start();
  pool = new pg.Pool({
    host: "127.0.0.1",
    port,
    user: "postgres",
    password: "isolated-test-only",
    database: "postgres",
    max: 8,
  });
  const dir = new URL("./migrations/", import.meta.url);
  for (const f of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
    await pool.query(await readFile(new URL(f, dir), "utf8"));
  }
  await pool.query("INSERT INTO access.guilds(guild_id,name,owner_id,approved) VALUES($1,'Commerce',$2,true)", [guild, buyer]);
  await pool.query("INSERT INTO commerce.referrals(code,guild_id,referrer_id,cycle) VALUES('ABC234',$1,$2,$3)", [guild, referrer, new Date().toISOString().slice(0, 7)]);
  await pool.query(
    "INSERT INTO commerce.catalog(sku,name,price_minor,membership_days,active) VALUES('account-management-membership','Account Management Membership',70000,30,true) ON CONFLICT (sku) DO UPDATE SET active=true, membership_days=30",
  );
}, { timeout: 120000 });

after(async () => {
  await pool?.end();
  await server?.stop();
});

test("Discord commerce scopes buyer and guild and shares transactional membership/referral fulfillment", async () => {
  let redeemReply = "";
  await respondToCommerceCommand({
    name: "referral",
    subcommand: "redeem",
    userId: buyer,
    guildId: guild,
    isOwner: false,
    canManage: false,
    userScopes: [],
    key: "discord-redeem-key",
    options: { code: "ABC234" },
    paymentOrigin: origin,
    payeeVpa: "merchant@bank",
    payeeName: "Studio",
    usdtAddress: "",
    reply: async (s) => { redeemReply = s; },
  }, pool);
  assert.match(redeemReply, /ABC234|applied|attached|redeem/i);
  let createReply = "";
  await respondToCommerceCommand({
    name: "orders",
    subcommand: "create",
    userId: buyer,
    guildId: guild,
    isOwner: false,
    canManage: false,
    userScopes: [],
    key: "discord-settlement-key",
    options: { sku: "account-management-membership" },
    paymentOrigin: origin,
    payeeVpa: "merchant@bank",
    payeeName: "Studio",
    usdtAddress: "",
    reply: async (s) => { createReply = s; },
  }, pool);
  assert.match(createReply, /Successfully/);
  const row = (await pool.query("SELECT * FROM commerce.orders WHERE idempotency_key='ord-discord-settlement-key'")).rows[0];
  async function command(name, subcommand, userId, guildId, canManage = false, options = {}) {
    let reply = "";
    await respondToCommerceCommand({
      name,
      subcommand,
      userId,
      guildId,
      canManage,
      isOwner: false,
      userScopes: [],
      key: `interaction-${name}-${subcommand}-${guildId}-${userId}`,
      options: { order_id: row.order_id, ...options },
      reply: async (s) => { reply = s; },
    }, pool);
    return reply;
  }
  assert.match(await command("orders", "status", referrer, guild), /not found/);
  assert.match(await command("orders", "status", referrer, "999999999999999999", true), /not found/);
  assert.match(await command("orders", "claim", referrer, guild, false, { proof: "foreign-proof" }), /failed/);
  assert.equal((await pool.query("SELECT status FROM commerce.orders WHERE order_id=$1", [row.order_id])).rows[0].status, "pending");
  assert.match(await command("orders", "claim", buyer, guild, false, { proof: "upi:555555555555" }), /Submitted/);
  assert.match(await command("orders", "settle", referrer, "999999999999999999", true), /failed/);
  assert.match(await command("orders", "settle", referrer, guild, true), /successfully/);
  assert.equal((await pool.query("SELECT status FROM commerce.claims WHERE order_id=$1", [row.order_id])).rows[0].status, "confirmed");
  const afterMem = (await pool.query("SELECT expires_at FROM commerce.memberships WHERE guild_id=$1 AND user_id=$2", [guild, buyer])).rows[0].expires_at;
  assert.ok(afterMem.getTime() > Date.now() + 29 * 86400000);
  assert.equal((await pool.query("SELECT uses FROM commerce.referrals WHERE code='ABC234'")).rows[0].uses, 1);
  await command("orders", "settle", referrer, guild, true);
  assert.equal((await pool.query("SELECT expires_at FROM commerce.memberships WHERE guild_id=$1 AND user_id=$2", [guild, buyer])).rows[0].expires_at.getTime(), afterMem.getTime());
});

test("Discord-created membership captures immutable service and duration snapshot", async () => {
  let reply = "";
  await respondToCommerceCommand({
    name: "orders",
    subcommand: "create",
    userId: buyer,
    guildId: guild,
    isOwner: false,
    canManage: false,
    userScopes: [],
    key: "discord-create-membership",
    options: { sku: "account-management-membership" },
    paymentOrigin: origin,
    payeeVpa: "merchant@bank",
    payeeName: "Studio",
    usdtAddress: "",
    reply: async (s) => { reply = s; },
  }, pool);
  assert.match(reply, /Successfully/);
  const row = (await pool.query("SELECT * FROM commerce.orders WHERE idempotency_key='ord-discord-create-membership'")).rows[0];
  assert.equal(row.membership_days, 30);
  assert.ok(row.service_name);
  assert.match(row.public_id, /^RP-[A-Z0-9]{6}$/);
  assert.match(reply, new RegExp(`verify\\?id=${row.public_id}`));
});

test("Discord staff rejection is final on a claimed order", async () => {
  let createReply = "";
  await respondToCommerceCommand({
    name: "orders",
    subcommand: "create",
    userId: buyer,
    guildId: guild,
    isOwner: false,
    canManage: false,
    userScopes: [],
    key: "discord-reject-key",
    options: { sku: "account-management-membership" },
    paymentOrigin: origin,
    payeeVpa: "merchant@bank",
    payeeName: "Studio",
    usdtAddress: "",
    reply: async (s) => { createReply = s; },
  }, pool);
  assert.match(createReply, /Successfully/);
  const order = (await pool.query("SELECT * FROM commerce.orders WHERE idempotency_key='ord-discord-reject-key'")).rows[0];
  const staffCommand = async (subcommand, options = {}) => {
    let reply = "";
    await respondToCommerceCommand({
      name: "orders",
      subcommand,
      userId: referrer,
      guildId: guild,
      isOwner: false,
      canManage: true,
      userScopes: [],
      key: `phase4-${subcommand}-${order.order_id}`,
      options: { order_id: order.order_id, ...options },
      reply: async (s) => { reply = s; },
    }, pool);
    return reply;
  };
  let claimReply = "";
  await respondToCommerceCommand({
    name: "orders",
    subcommand: "claim",
    userId: buyer,
    guildId: guild,
    isOwner: false,
    canManage: false,
    userScopes: [],
    key: "discord-reject-claim",
    options: { order_id: order.order_id, proof: "upi:777777777777" },
    reply: async (s) => { claimReply = s; },
  }, pool);
  assert.match(claimReply, /Submitted/);
  assert.match(await staffCommand("reject"), /rejected/i);
  assert.equal((await pool.query("SELECT status FROM commerce.orders WHERE order_id=$1", [order.order_id])).rows[0].status, "rejected");
  assert.equal((await pool.query("SELECT status FROM commerce.claims WHERE order_id=$1", [order.order_id])).rows[0].status, "rejected");
  assert.match(await staffCommand("reject"), /failed/i);
  assert.match(await staffCommand("settle"), /failed/i);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM commerce.settlements WHERE order_id=$1", [order.order_id])).rows[0].n, 0);
  assert.doesNotMatch(await staffCommand("review"), new RegExp(order.public_id));
});
