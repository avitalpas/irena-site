function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function requireEnv(env, key) {
  const val = env[key];
  if (!val) throw new Error(`Missing env var: ${key}`);
  return val;
}

export async function onRequestGet(context) {
  try {
    const { env } = context;

    const NOTION_TOKEN = requireEnv(env, "NOTION_TOKEN");
    const NOTION_SONGS_DB_ID = requireEnv(env, "NOTION_SONGS_DB_ID");

    // UTC "today start" כדי שהשוואה תהיה עקבית
    const now = new Date();
    const todayIso = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
      .toISOString();

    const queryOne = async (filter, direction) => {
      const res = await fetch(`https://api.notion.com/v1/databases/${NOTION_SONGS_DB_ID}/query`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${NOTION_TOKEN}`,
          "Notion-Version": "2022-06-28",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          page_size: 1,
          sorts: [{ property: "תאריך הפצה", direction }],
          filter,
        }),
      });
      if (!res.ok) {
        const t = await res.text().catch(() => "");
        throw new Error(`Notion query failed: ${t}`);
      }
      const data = await res.json();
      return data?.results?.[0] || null;
    };

    // שיר עתידי: הקרוב ביותר שעדיין לא הופץ
    let row = await queryOne(
      {
        and: [
          { property: "תאריך הפצה", date: { is_not_empty: true } },
          { property: "תאריך הפצה", date: { on_or_after: todayIso } },
          { property: "סטטוס הפצה", status: { does_not_equal: "הופץ כשיר מלא" } },
        ],
      },
      "ascending"
    );
    let kind = "upcoming";

    // אין שיר עתידי: השיר האחרון שהופץ
    if (!row) {
      row = await queryOne(
        {
          and: [
            { property: "תאריך הפצה", date: { is_not_empty: true } },
            { property: "תאריך הפצה", date: { on_or_before: todayIso } },
            { property: "סטטוס הפצה", status: { equals: "הופץ כשיר מלא" } },
            // רק שירים מלאים, לא שורטים לסושיאל
            { property: "גודל", select: { equals: "ליוטיוב" } },
          ],
        },
        "descending"
      );
      kind = "released";
    }

    if (!row) return json(200, { ok: true, song: null });

    // חילוץ שדות לפי שמות העמודות
    const props = row.properties || {};

    const title =
      props["שם"]?.title?.[0]?.plain_text ||
      props["שם"]?.title?.[0]?.text?.content ||
      "";

    const releaseDateIso = props["תאריך הפצה"]?.date?.start || null;

    const releaseShort =
      props["Release (DD.MM)"]?.formula?.string || null;

    const ytUrl =
      props["YouTube reminder URL"]?.url || null;

    const spUrl =
      props["Spotify pre-save URL"]?.url || null;

    const coverFile = props["תמונה"]?.files?.[0];
    const coverUrl =
      coverFile?.file?.url || coverFile?.external?.url || null;

    return json(200, {
      ok: true,
      kind,
      song: {
        title,
        releaseDateIso,
        releaseShort,
        ytUrl,
        spUrl,
        coverUrl,
      },
    });
  } catch (e) {
    return json(500, { ok: false, error: e?.message || "Server error" });
  }
}