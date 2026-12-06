import Link from "next/link";

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 text-sm leading-relaxed text-slate-700">
      <Link href="/" className="text-xs font-semibold text-blue-600 hover:underline">
        &larr; Kembali ke Dashboard
      </Link>
      <h1 className="mt-4 text-2xl font-bold text-slate-900">Kebijakan Privasi</h1>
      <p className="mt-2 text-xs text-slate-500">Diperbarui: 6 Desember 2026</p>
      <div className="mt-6 space-y-4">
        <p>
          Aplikasi <strong>IFP Smartboard Tracker 2026</strong> hanya menampilkan data publik satuan pendidikan (NPSN, nama sekolah, alamat, dan koordinat) dari Data Referensi Kemendikdasmen serta status pengiriman publik dari mitra logistik SarTrans.
        </p>
        <p>
          Aplikasi ini tidak mengumpulkan data pribadi pengguna, tidak memerlukan registrasi akun, dan tidak menjual atau membagikan data kepada pihak ketiga.
        </p>
      </div>
    </main>
  );
}
