// Which developer's group a question goes to (28 Dec 2026: a question about Gardens R8, Modon's project in the New Capital,
// went to Modon's Ras El Hekma group. The two groups had the same name but for one capital letter, and the group was picked
// by its developer, not by the project). The group whose own messages carry the project's units comes first, and Ahmed is
// shown who writes in a group whenever two have nearly the same name.

type Json = Record<string, unknown>;
// deno-lint-ignore no-explicit-any
type Db = { from: (table: string) => any };
const text = (value: unknown) => (typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim());
export const plainName = (value: unknown) => text(value).toLowerCase().replace(/[^a-z0-9\u0621-\u064a]+/g, "");
const NOT_DEVELOPER = /sales|consultant|فريق|سيلز|admin|website/i;

export type Group = { id: string; name: string; /** Units of the project that came from this group. */ units: number; /** Who wrote in it last, not Ahmed. */ who: string };

/** The developers' groups we follow. */
export const developerGroups = (rows: Json[]) => rows.filter((row) => row.track === true && /@g\.us$/.test(text(row.group_id)) && !NOT_DEVELOPER.test(text(row.name)));

/** How many units of this project came from each group. */
export async function unitsByGroup(db: Db, project: string): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!project) return out;
  const { data, error } = await db.from("wa_unit_inbox").select("source_group_id").eq("project_name", project).order("id", { ascending: false }).limit(1000);
  if (error) throw new Error(error.message);
  for (const row of (data ?? []) as Json[]) { const id = text(row.source_group_id); if (id) out.set(id, (out.get(id) ?? 0) + 1); }
  return out;
}

/** The one group this project's units come from, or "" when none stands out. */
export function clearSeller(units: Map<string, number>, groups: Json[]): string {
  const ours = new Set(developerGroups(groups).map((row) => text(row.group_id)));
  const best = [...units].filter(([id]) => ours.has(id)).sort((a, b) => b[1] - a[1]);
  return best.length && (best.length === 1 || best[0][1] >= best[1][1] * 3) ? best[0][0] : "";
}

async function lastWriter(db: Db, groupId: string): Promise<string> {
  const { data } = await db.from("wa_message_log").select("sender").eq("group_id", groupId).order("id", { ascending: false }).limit(15);
  return ((data ?? []) as Json[]).map((row) => text(row.sender)).find((name) => name && !/@|^\d+$|sentrecy/i.test(name)) ?? "";
}

/** The groups a question about this project may belong to: those that sell it, and those named like the one it has now. */
export async function groupsFor(db: Db, project: string, current: { id: string; name: string }): Promise<Group[]> {
  const [{ data }, units] = await Promise.all([db.from("wa_groups").select("group_id,name,track").limit(1000), unitsByGroup(db, project)]);
  const rows = developerGroups((data ?? []) as Json[]).filter((row) => {
    const id = text(row.group_id);
    return id === current.id || units.has(id) || plainName(row.name) === plainName(current.name);
  }).sort((a, b) => (units.get(text(b.group_id)) ?? 0) - (units.get(text(a.group_id)) ?? 0)).slice(0, 6);
  return await Promise.all(rows.map(async (row) => ({ id: text(row.group_id), name: text(row.name), units: units.get(text(row.group_id)) ?? 0, who: await lastWriter(db, text(row.group_id)) })));
}

/** Every group he may name, for Claude to find "سوديك" or "حسن علام" in. Names only. */
export async function groupList(db: Db): Promise<string> {
  const { data } = await db.from("wa_groups").select("group_id,name,developer,track").limit(1000);
  return developerGroups((data ?? []) as Json[]).filter((row) => text(row.name)).sort((a, b) => text(a.name).localeCompare(text(b.name))).map((row) => `- ${text(row.name).replace(/\s*\n\s*/g, " ")}${text(row.developer) ? ` (developer: ${text(row.developer)})` : ""}`).join("\n");
}

/** The group's name as Ahmed can tell it: with the last person who wrote in it. */
export const groupLabel = (group: { name: string; who?: string }) => `${group.name}${group.who ? ` (آخر حد كتب فيه: ${group.who})` : ""}`;

/** Its plain name, or its name with a person when another group is called nearly the same. */
export const tellApart = (group: Group | undefined, all: Group[], name: string) =>
  group && all.some((other) => other.id !== group.id && plainName(other.name) === plainName(group.name)) ? groupLabel(group) : name;

/** The group he means. said = its name, from the list he was shown or his own words. Never the one it is in now. */
export async function pickGroup(db: Db, said: string, project: string, current: { id: string; name: string }): Promise<{ one?: Group; options: Group[]; known: boolean }> {
  const near = await groupsFor(db, project, current), options = near.filter((group) => group.id !== current.id);
  if (!said) {
    const selling = options.filter((group) => group.units);
    return { one: selling.length === 1 ? selling[0] : options.length === 1 ? options[0] : undefined, options, known: true };
  }
  const { data } = await db.from("wa_groups").select("group_id,name,track").limit(1000);
  const all: Group[] = [...options, ...developerGroups((data ?? []) as Json[]).filter((row) => text(row.group_id) !== current.id && !options.some((group) => group.id === text(row.group_id))).map((row) => ({ id: text(row.group_id), name: text(row.name), units: 0, who: "" }))];
  const want = plainName(said);
  const found = [all.filter((group) => group.name === said), all.filter((group) => plainName(group.name) === want), want.length >= 3 ? all.filter((group) => plainName(group.name).includes(want)) : []].find((list) => list.length) ?? [];
  if (found.length === 1) return { one: { ...found[0], who: found[0].who || await lastWriter(db, found[0].id) }, options, known: true };
  return { options: found.length ? await Promise.all(found.slice(0, 6).map(async (group) => ({ ...group, who: group.who || await lastWriter(db, group.id) }))) : options, known: found.length > 0 };
}
