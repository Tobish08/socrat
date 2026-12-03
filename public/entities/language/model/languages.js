const ISO_639_1 =
  "aa ab ae af ak am an ar as av ay az ba be bg bh bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia ie ig ii ik io is ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu".split(
    " ",
  );
const EXTRA_LANGUAGE_CODES =
  "yue fil ceb ckb haw sah kab ast mai bho".split(" ");

export function getSystemLanguageTags() {
  return [...new Set([...(navigator.languages || []), navigator.language])]
    .filter(Boolean)
    .flatMap((tag) => {
      try {
        const locale = new Intl.Locale(tag);
        return [locale.toString().toLowerCase(), locale.language.toLowerCase()];
      } catch {
        return [];
      }
    });
}

function capitalize(value) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function buildLanguages() {
  let ruNames;
  let enNames;
  try {
    ruNames = new Intl.DisplayNames(["ru"], { type: "language" });
    enNames = new Intl.DisplayNames(["en"], { type: "language" });
  } catch {
    return [];
  }

  const codes = [
    ...new Set([
      ...ISO_639_1,
      ...EXTRA_LANGUAGE_CODES,
      ...getSystemLanguageTags(),
    ]),
  ];

  return codes
    .flatMap((code) => {
      try {
        const ru = ruNames.of(code);
        const en = enNames.of(code);
        if (!ru || ru === code || !en || en === code) return [];
        let native = ru;
        try {
          native =
            new Intl.DisplayNames([code], { type: "language" }).of(code) || ru;
        } catch {}
        return [
          {
            code,
            ru: capitalize(ru),
            en: capitalize(en),
            native: capitalize(native),
          },
        ];
      } catch {
        return [];
      }
    })
    .sort((a, b) => a.ru.localeCompare(b.ru, "ru"));
}

export const LANGS = buildLanguages();
export { capitalize };
