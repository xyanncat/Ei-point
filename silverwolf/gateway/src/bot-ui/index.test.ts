import test from "node:test";
import assert from "node:assert/strict";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags } from "discord.js";
import {
  commonCommandDefinitions,
  createEiEmbed,
  createVoiceMediaCard,
  identityTheme,
  isCommonCommand,
  resolveEmbedImage,
  respondToCommonCommand,
  toEiComponentPayload,
  toEiEmbedPayload,
  withEiEmbedReplies,
} from "./index.js";

test("common commands retain their names", () => {
  assert.deepEqual(commonCommandDefinitions().map((command) => command.name), ["botinfo", "ping", "about"]);
  assert.equal(isCommonCommand("about"), true);
  assert.equal(isCommonCommand("ask"), false);
});

test("voice media card embeds playable media without a file tile or accent colour", () => {
  const payload = createVoiceMediaCard({
    title: "Cyrene · Voice",
    description: "Press Play to listen.",
    mediaUrl: "attachment://cyrene.mp4",
    imageKey: "cyrene",
  });
  assert.equal(payload.flags, 32768);
  const container = (payload.components[0] as { toJSON(): any }).toJSON();
  assert.equal(container.type, 17);
  assert.equal(container.accent_color, undefined);
  assert.equal(container.components.some((component: any) => component.type === 13), false);
  const gallery = container.components.find((component: any) => component.type === 12);
  assert.ok(gallery, "media gallery must be present");
  assert.equal(gallery.items[0].media.url, "attachment://cyrene.mp4");
  assert.ok(gallery.items[0].description);
});

test("each identity uses its own artwork without a shared default", () => {
  const previousShared = process.env.EI_POINT_EMBED_IMAGE_URL;
  const previousCyrene = process.env.EI_POINT_EMBED_IMAGE_CYRENE;
  const previousCipher = process.env.EI_POINT_EMBED_IMAGE_CIPHER;
  delete process.env.EI_POINT_EMBED_IMAGE_URL;
  delete process.env.EI_POINT_EMBED_IMAGE_CYRENE;
  delete process.env.EI_POINT_EMBED_IMAGE_CIPHER;
  try {
    assert.match(resolveEmbedImage("cyrene") ?? "", /\/cyrene\/assets\/embed\.png$/);
    assert.match(resolveEmbedImage("robin") ?? "", /\/robin\/assets\/embed\.png$/);
    assert.match(resolveEmbedImage("silverwolf") ?? "", /\/silverwolf\/assets\/embed\.png$/);
    assert.equal(resolveEmbedImage("unknown"), undefined);
    const embed = createEiEmbed({ title: "Test", description: "Body", imageKey: "cyrene" }).toJSON();
    assert.match(embed.image?.url ?? "", /\/cyrene\/assets\/embed\.png$/);
    assert.ok(JSON.stringify(toEiComponentPayload({ content: "Hello" }, "cipher")).includes("/cipher/assets/embed.png"));
  } finally {
    if (previousShared === undefined) delete process.env.EI_POINT_EMBED_IMAGE_URL;
    else process.env.EI_POINT_EMBED_IMAGE_URL = previousShared;
    if (previousCyrene === undefined) delete process.env.EI_POINT_EMBED_IMAGE_CYRENE;
    else process.env.EI_POINT_EMBED_IMAGE_CYRENE = previousCyrene;
    if (previousCipher === undefined) delete process.env.EI_POINT_EMBED_IMAGE_CIPHER;
    else process.env.EI_POINT_EMBED_IMAGE_CIPHER = previousCipher;
  }
});

test("unknown identity with no artwork omits the media gallery", () => {
  const previous = process.env.EI_POINT_EMBED_IMAGE_URL;
  delete process.env.EI_POINT_EMBED_IMAGE_URL;
  try {
    const payload = toEiComponentPayload({ content: "Hello" }, "unknown");
    assert.equal(JSON.stringify(payload).includes('"type":12'), false);
  } finally {
    if (previous === undefined) delete process.env.EI_POINT_EMBED_IMAGE_URL;
    else process.env.EI_POINT_EMBED_IMAGE_URL = previous;
  }
});

test("common commands carry the calling bot's identity art and footer", async () => {
  const previousShared = process.env.EI_POINT_EMBED_IMAGE_URL;
  const previousCyrene = process.env.EI_POINT_EMBED_IMAGE_CYRENE;
  process.env.EI_POINT_EMBED_IMAGE_URL = "https://example.test/shared.png";
  process.env.EI_POINT_EMBED_IMAGE_CYRENE = "https://example.test/cyrene.png";
  try {
    let payload: any;
    const interaction = {
      commandName: "ping",
      deferred: false,
      replied: false,
      client: { ws: { ping: 123 } },
      reply: async (value: unknown) => { payload = value; },
    };
    const handled = await respondToCommonCommand(interaction as never, "Cyrene", "AI bot");
    assert.equal(handled, true);
    const body = JSON.stringify(payload);
    assert.ok(body.includes("https://example.test/cyrene.png"));
    assert.ok(body.includes("Cyrene"));
    assert.ok(!body.includes("https://example.test/shared.png"));
  } finally {
    if (previousShared === undefined) delete process.env.EI_POINT_EMBED_IMAGE_URL;
    else process.env.EI_POINT_EMBED_IMAGE_URL = previousShared;
    if (previousCyrene === undefined) delete process.env.EI_POINT_EMBED_IMAGE_CYRENE;
    else process.env.EI_POINT_EMBED_IMAGE_CYRENE = previousCyrene;
  }
});

test("legacy text and embed fields become container text without losing either", async () => {
  let sent: any;
  const interaction = withEiEmbedReplies({ reply: async (payload: unknown) => { sent = payload; } });
  await interaction.reply({
    content: "Preview is ready.",
    embeds: [new EmbedBuilder().setTitle("Custom").setDescription("Custom body").addFields({ name: "Status", value: "Ready" })],
  });
  assert.equal(sent.flags & MessageFlags.IsComponentsV2, MessageFlags.IsComponentsV2);
  assert.equal(sent.content, undefined);
  assert.equal(sent.embeds, undefined);
  assert.equal(sent.components[0].type, 17);
  assert.equal(sent.components[0].accent_color, undefined);
  const body = JSON.stringify(sent.components);
  for (const text of ["Preview is ready.", "Custom", "Custom body", "Status", "Ready"]) assert.ok(body.includes(text));
});

test("brand media and empty text remain visible", () => {
  const previous = process.env.EI_POINT_EMBED_IMAGE_URL;
  process.env.EI_POINT_EMBED_IMAGE_URL = "https://example.test/brand.png";
  try {
    assert.equal(createEiEmbed({ title: "Test", description: "Body" }).toJSON().image?.url, "https://example.test/brand.png");
    const body = JSON.stringify(toEiEmbedPayload(""));
    assert.ok(body.includes("No additional details."));
    assert.ok(body.includes("https://example.test/brand.png"));
    assert.ok(body.includes("\"type\":12"));
  } finally {
    if (previous === undefined) delete process.env.EI_POINT_EMBED_IMAGE_URL;
    else process.env.EI_POINT_EMBED_IMAGE_URL = previous;
  }
});

test("files and buttons are rendered inside the container and uploads survive", () => {
  const files = [{ attachment: Buffer.from("audio"), name: "cyrene.wav" }];
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("cancel:123").setLabel("Cancel").setStyle(ButtonStyle.Secondary),
  );
  const payload = toEiComponentPayload({ content: "Ready", files, components: [row], ephemeral: true });
  assert.equal(payload.flags, MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral);
  const children = (payload.components[0] as any).components;
  assert.ok(children.some((child: any) => child.type === 13 && child.file.url === "attachment://cyrene.wav"));
  assert.ok(JSON.stringify(children).includes("cancel:123"));
  assert.equal((payload as any).files, files);
  assert.equal((payload.components[0] as any).accent_color, undefined);
});

test("V2 payloads pass through repeated wrapping without duplicate containers", () => {
  const first = toEiComponentPayload({ content: "Done", allowedMentions: { users: ["123"] } });
  const second = toEiComponentPayload(first as never);
  assert.deepEqual(second, first);
});

test("deferred edit and followup conversion preserves methods, flags and mention restrictions", async () => {
  const seen: any[] = [];
  const target = {
    deferred: true,
    editReply: async function (value: unknown) { assert.equal(this.deferred, true); seen.push(value); },
    followUp: async (value: unknown) => { seen.push(value); },
  };
  const interaction = withEiEmbedReplies(target);
  await interaction.editReply("Finished");
  await interaction.followUp({ content: "Private", flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
  assert.equal((seen[0] as any).flags & MessageFlags.IsComponentsV2, MessageFlags.IsComponentsV2);
  assert.equal((seen[1] as any).flags, MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral);
  assert.deepEqual((seen[1] as any).allowedMentions, { parse: [] });
});

test("per-identity image override and colourless footer survive conversion", () => {
  const previousShared = process.env.EI_POINT_EMBED_IMAGE_URL;
  const previousHimiko = process.env.EI_POINT_EMBED_IMAGE_HIMIKO;
  process.env.EI_POINT_EMBED_IMAGE_URL = "https://example.test/shared.png";
  process.env.EI_POINT_EMBED_IMAGE_HIMIKO = "https://example.test/himiko.png";
  try {
    const payload = toEiComponentPayload({ content: "Hello" }, "himiko");
    const body = JSON.stringify(payload);
    assert.ok(body.includes("https://example.test/himiko.png"));
    assert.ok(body.includes("Himiko"));
    assert.equal((payload.components[0] as any).accent_color, undefined);
    assert.equal(identityTheme("himiko")?.color, 0xb0304c);
  } finally {
    if (previousShared === undefined) delete process.env.EI_POINT_EMBED_IMAGE_URL;
    else process.env.EI_POINT_EMBED_IMAGE_URL = previousShared;
    if (previousHimiko === undefined) delete process.env.EI_POINT_EMBED_IMAGE_HIMIKO;
    else process.env.EI_POINT_EMBED_IMAGE_HIMIKO = previousHimiko;
  }
});
