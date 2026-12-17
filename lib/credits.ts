/**
 * Stüdyo OS künyesi: projenin başyaratıcıları.
 * Uygulama içi künye, dışa aktarılan eserlerin imzası, README, LICENSE ve package.json bu bilgiyi taşır.
 */
export const CREATORS = ["Esat Kaya", "Ahmet Argiş"] as const;
export const CREATORS_LINE = CREATORS.join(" & ");
export const CREDIT_LINE = `Başyaratıcılar: ${CREATORS_LINE}`;

/** Stüdyonun resmî adresi */
export const SITE = "studyo-os.org";
export const SITE_URL = `https://${SITE}`;

/** Kaynak kod deposu (herkese açık GitHub). Değişirse yalnızca burayı ve README'leri güncelle. */
export const REPO_URL = "https://github.com/imaginistan/studyo-os";

/**
 * Stüdyo OS'un içinde üretildiği kolektif. "by Imaginistan" imzası (components/brand/ByImaginistan.tsx,
 * README rozetleri, NOTICE) bu adrese bağlanır; başyaratıcı künyesinin yerini almaz, yanında durur.
 */
export const COLLECTIVE = "Imaginistan";
export const COLLECTIVE_URL = "https://imaginistan.org";
