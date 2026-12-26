export interface RegionDef {
  slug: string;
  name: string;
  shortName: string;
  npsnFile: string;
}

export const REGIONS: RegionDef[] = [
  { slug: "kab_mojokerto", name: "Kabupaten Mojokerto", shortName: "Kab. Mojokerto", npsnFile: "npsn_kab_mojokerto.csv" },
  { slug: "kota_mojokerto", name: "Kota Mojokerto", shortName: "Kota Mojokerto", npsnFile: "npsn_kota_mojokerto.csv" },
  { slug: "kab_jombang", name: "Kabupaten Jombang", shortName: "Kab. Jombang", npsnFile: "npsn_jombang.csv" },
  { slug: "kab_lamongan", name: "Kabupaten Lamongan", shortName: "Kab. Lamongan", npsnFile: "npsn_kab_lamongan.csv" },
  { slug: "kab_sidoarjo", name: "Kabupaten Sidoarjo", shortName: "Kab. Sidoarjo", npsnFile: "npsn_kab_sidoarjo.csv" },
  { slug: "kota_surabaya", name: "Kota Surabaya", shortName: "Kota Surabaya", npsnFile: "npsn_kota_surabaya.csv" },
  { slug: "kab_bojonegoro", name: "Kabupaten Bojonegoro", shortName: "Kab. Bojonegoro", npsnFile: "npsn_kab_bojonegoro.csv" },
  { slug: "kab_gresik", name: "Kabupaten Gresik", shortName: "Kab. Gresik", npsnFile: "npsn_kab_gresik.csv" },
];

export const REGION_MAP: Record<string, RegionDef> = Object.fromEntries(
  REGIONS.map((r) => [r.slug, r])
);
