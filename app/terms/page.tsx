import Link from "next/link";

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 text-sm leading-relaxed text-slate-700">
      <Link href="/" className="text-xs font-semibold text-blue-600 hover:underline">
        &larr; Kembali ke Dashboard
      </Link>
      <h1 className="mt-4 text-2xl font-bold text-slate-900">Syarat &amp; Ketentuan</h1>
      <p className="mt-2 text-xs text-slate-500">Diperbarui: 6 Desember 2026</p>
      <div className="mt-6 space-y-4">
        <p>
          Informasi pelacakan yang ditampilkan pada platform ini bersifat informatif dan bersumber langsung dari sistem publik <code>sartrans.co.id/track</code> serta <code>referensi.data.kemendikdasmen.go.id</code>.
        </p>
        <p>
          Pengguna disarankan tetap melakukan konfirmasi resmi dengan pihak sekolah penerima atau dinas pendidikan setempat untuk keperluan administrasi BAST.
        </p>
      </div>
    </main>
  );
}
