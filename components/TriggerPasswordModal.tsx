"use client";

import { useState } from "react";
import { Lock, X } from "lucide-react";

interface Props {
  open: boolean;
  title: string;
  onClose: () => void;
  onConfirm: (password: string) => void;
}

export default function TriggerPasswordModal({ open, title, onClose, onConfirm }: Props) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  if (!open) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!password.trim()) {
      setError("Password wajib diisi.");
      return;
    }
    if (password.trim() !== "1fp2026") {
      setError("Password salah.");
      return;
    }
    const valid = password.trim();
    setPassword("");
    setError("");
    onConfirm(valid);
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 px-4 backdrop-blur-xs">
      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-lg">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Lock className="h-4 w-4 text-blue-600" />
            <span>Konfirmasi Trigger</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setPassword("");
              setError("");
              onClose();
            }}
            aria-label="Tutup"
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-xs text-slate-700">{title}</p>

        <form onSubmit={handleSubmit} className="mt-3 space-y-3">
          <input
            type="password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setError("");
            }}
            placeholder="Masukkan password trigger..."
            autoFocus
            className="min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 text-base text-slate-900 focus:border-blue-600 focus:outline-none sm:text-sm"
          />
          {error && <p className="text-xs font-medium text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setPassword("");
                setError("");
                onClose();
              }}
              className="min-h-[42px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="min-h-[42px] flex-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Jalankan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
