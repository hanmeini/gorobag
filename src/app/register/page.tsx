"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
  ShoppingBag,
  Store,
  User,
} from "lucide-react";
import { LogoMark } from "@/components/illustrations";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  CATEGORY_LABELS,
  CATEGORY_LIST,
  type UserRole,
  type VendorCategory,
} from "@/types/database";

export default function RegisterPage() {
  const router = useRouter();
  const [role, setRole] = useState<UserRole>("buyer");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [cartName, setCartName] = useState("");
  const [category, setCategory] = useState<VendorCategory>("bakso");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!isSupabaseConfigured()) {
      setErrorMsg(
        "Konfigurasi Supabase belum diisi di .env.local. Jalankan setup Supabase terlebih dahulu."
      );
      return;
    }

    if (password.length < 6) {
      setErrorMsg("Kata sandi minimal 6 karakter.");
      return;
    }

    if (role === "vendor" && cartName.trim().length < 2) {
      setErrorMsg("Nama gerobak wajib diisi untuk akun pedagang.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            role,
            ...(role === "vendor"
              ? { cart_name: cartName.trim(), category }
              : {}),
          },
        },
      });

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      if (data.session) {
        router.push(role === "vendor" ? "/vendor" : "/");
        router.refresh();
        return;
      }

      setSuccessMsg(
        "Pendaftaran berhasil! Silakan cek email untuk verifikasi akun sebelum masuk."
      );
    } catch {
      setErrorMsg("Terjadi kesalahan saat mendaftar. Silakan coba lagi.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] px-4 py-10">
      <div className="w-full max-w-md">
        <Link
          href="/"
          className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-[#475569] transition-colors hover:text-[#0F172A]"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Peta
        </Link>

        <div className="overflow-hidden rounded-3xl border border-[#E2E8F0] bg-white shadow-sm">
          <div className="relative h-44 bg-gradient-to-br from-green-50 via-[#E8F8EC] to-amber-50 sm:h-52">
            <Image
              src="/illustrations/eating-together.svg"
              alt="Ilustrasi teman-teman makan jajanan bersama"
              fill
              priority
              className="object-contain p-3"
            />
            <span className="absolute bottom-3 left-4 rounded-full bg-[#00AA13] px-3 py-1 text-[11px] font-black uppercase tracking-wide text-white shadow-sm">
              Jajan keliling, tanpa nunggu
            </span>
          </div>
          <div className="p-6 sm:p-8">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl bg-green-50 shadow-sm">
              <LogoMark className="h-10 w-10" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-[#0F172A]">
                Daftar Akun Geroobag
              </h1>
              <p className="text-xs text-[#475569]">
                Satu akun untuk pembeli atau pedagang keliling
              </p>
            </div>
          </div>

          {/* Role Toggle */}
          <div
            role="tablist"
            aria-label="Pilih peran akun"
            className="mb-6 grid grid-cols-2 gap-1.5 rounded-2xl bg-[#F8FAFC] p-1.5 border border-[#E2E8F0]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={role === "buyer"}
              onClick={() => setRole("buyer")}
              className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-all ${
                role === "buyer"
                  ? "bg-white text-[#0F172A] shadow-sm border border-[#E2E8F0]"
                  : "text-[#475569] hover:text-[#0F172A]"
              }`}
            >
              <ShoppingBag className="h-4 w-4" />
              Pembeli
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={role === "vendor"}
              onClick={() => setRole("vendor")}
              className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-all ${
                role === "vendor"
                  ? "bg-white text-[#0F172A] shadow-sm border border-[#E2E8F0]"
                  : "text-[#475569] hover:text-[#0F172A]"
              }`}
            >
              <Store className="h-4 w-4" />
              Pedagang
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
            >
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="mb-5 flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <button
              type="button"
              disabled={loading}
              onClick={async () => {
                setErrorMsg(null);
                if (!isSupabaseConfigured()) {
                  setErrorMsg(
                    "Konfigurasi Supabase belum diisi di .env.local."
                  );
                  return;
                }
                setLoading(true);
                try {
                  const supabase = createClient();
                  const { error } = await supabase.auth.signInWithOAuth({
                    provider: "google",
                    options: {
                      redirectTo: `${window.location.origin}/${role === "vendor" ? "vendor" : ""}`,
                    },
                  });
                  if (error) {
                    setErrorMsg(
                      "Login Google belum diaktifkan di Supabase Auth Providers. Gunakan formulir email di bawah."
                    );
                  }
                } catch {
                  setErrorMsg("Gagal menghubungkan ke Google.");
                } finally {
                  setLoading(false);
                }
              }}
              className="flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-2xl border border-[#E2E8F0] bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC] disabled:opacity-60"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 10.2v3.9h5.5c-.2 1.2-1.4 3.6-5.5 3.6-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.1 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
                />
              </svg>
              Daftar Cepat dengan Google
            </button>
            <div>
              <label
                htmlFor="reg-name"
                className="mb-1.5 block text-sm font-medium text-[#0F172A]"
              >
                Nama Lengkap
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#475569]" />
                <input
                  id="reg-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  className="w-full rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] py-3 pl-10 pr-4 text-sm text-[#0F172A] outline-none transition-colors focus:border-[#00AA13] focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="reg-email"
                className="mb-1.5 block text-sm font-medium text-[#0F172A]"
              >
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#475569]" />
                <input
                  id="reg-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  className="w-full rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] py-3 pl-10 pr-4 text-sm text-[#0F172A] outline-none transition-colors focus:border-[#00AA13] focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="reg-password"
                className="mb-1.5 block text-sm font-medium text-[#0F172A]"
              >
                Kata Sandi
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#475569]" />
                <input
                  id="reg-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] py-3 pl-10 pr-4 text-sm text-[#0F172A] outline-none transition-colors focus:border-[#00AA13] focus:bg-white"
                />
              </div>
            </div>

            {role === "vendor" && (
              <div className="space-y-4 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <div>
                  <label
                    htmlFor="reg-cart-name"
                    className="mb-1.5 block text-sm font-medium text-[#0F172A]"
                  >
                    Nama Gerobak / Dagangan
                  </label>
                  <input
                    id="reg-cart-name"
                    type="text"
                    required
                    value={cartName}
                    onChange={(e) => setCartName(e.target.value)}
                    placeholder="Contoh: Bakso Malang Pak Budi"
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-sm text-[#0F172A] outline-none transition-colors focus:border-[#00AA13]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="reg-category"
                    className="mb-1.5 block text-sm font-medium text-[#0F172A]"
                  >
                    Kategori Jajanan
                  </label>
                  <select
                    id="reg-category"
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as VendorCategory)
                    }
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-sm text-[#0F172A] outline-none transition-colors focus:border-[#00AA13]"
                  >
                    {CATEGORY_LIST.map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#00AA13] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#00880F] disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Buat Akun {role === "vendor" ? "Pedagang" : "Pembeli"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-[#475569]">
            Sudah punya akun?{" "}
            <Link
              href="/login"
              className="font-semibold text-[#00AA13] hover:underline"
            >
              Masuk di sini
            </Link>
          </p>
          </div>
        </div>
      </div>
    </main>
  );
}
