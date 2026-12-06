import Link from "next/link";

export default function DeleteAccountPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 text-sm leading-relaxed text-slate-700">
      <Link href="/" className="text-xs font-semibold text-blue-600 hover:underline">
        &larr; Kembali ke Dashboard
      </Link>
      <h1 className="mt-4 text-2xl font-bold text-slate-900">Penghapusan Data</h1>
      <p className="mt-2 text-xs text-slate-500">Diperbarui: 6 Desember 2026</p>
      <div className="mt-6 space-y-4">
        <p>
          Aplikasi ini tidak menyimpan data akun pribadi pengguna. Seluruh data yang tersimpan di database Supabase hanya berupa data referensi sekolah publik dan nomor resi pengiriman IFP.
        </p>
        <p>
          Apabila terdapat permintaan koreksi atau penghapusan entri data sekolah/resi tertentu, pengelola dapat menghapusnya langsung melalui dashboard Supabase atau menghubungi administrator proyek.
        </p>
      </div>
    </main>
  );
}
