const DEFAULT_MASTER_IDS = ["1479589523426902208"] as const;
const snowflake = (value: string) => /^\d{17,20}$/.test(value);

function isMasterId(discordUserId: string | undefined | null, raw?: string): boolean {
  if (!discordUserId) return false;
  const parsed = (raw ?? "").split(",").map((id) => id.trim()).filter(snowflake);
  const ids = parsed.length ? parsed : DEFAULT_MASTER_IDS.filter(snowflake);
  return ids.includes(discordUserId);
}

export type ControlQuery = (
  sql: string,
  params?: unknown[],
) => Promise<Record<string, any>[]>;

export async function isControlEnabled(
  query: ControlQuery,
  guildId: string,
  botKey: string,
  command?: string,
  roleIds: string[] = [],
  actorId?: string | null,
): Promise<boolean> {
  const rows = await query(
    `SELECT g.approved, b.bot_key, COALESCE(c.server_paused,false) server_paused,
 COALESCE(s.enabled,true) enabled, COALESCE(s.paused,false) paused,
 p.enabled command_enabled,p.role_ids
 FROM access.guilds g JOIN config.bots b ON b.bot_key=$2 AND g.guild_id=ANY(b.guild_ids)
 LEFT JOIN config.guild_controls c ON c.guild_id=g.guild_id
 LEFT JOIN config.bot_states s ON s.guild_id=g.guild_id AND s.bot_key=b.bot_key
 LEFT JOIN config.command_permissions p ON p.guild_id=g.guild_id AND p.bot_key=b.bot_key AND p.command=$3
 WHERE g.guild_id=$1`,
    [guildId, botKey, command?.replace(/^\//, "") ?? null],
  );
  const row = rows[0];
  if (
    !row ||
    !row.approved ||
    !row.enabled ||
    row.paused ||
    row.server_paused ||
    row.command_enabled === false
  )
    return false;
  if (isMasterId(actorId ?? null, process.env.DASHBOARD_MASTER_IDS)) return true;
  return (
    !row.role_ids?.length ||
    row.role_ids.some((role: string) => roleIds.includes(role))
  );
}
