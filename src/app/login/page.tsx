"use client";

import { Suspense, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Loader2,
  Lock,
  Mail,
  ShoppingBag,
  Store,
} from "lucide-react";
import { LogoMark } from "@/components/illustrations";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

const DEMO_ACCOUNTS = {
  buyer: {
    email: "demo.pembeli@tengteng.id",
    password: "DemoJuri2027!",
  },
  vendor: {
    email: "demo.pedagang@tengteng.id",
    password: "DemoJuri2027!",
  },
} as const;

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next");
  const reason = searchParams.get("reason");
  const vendorName = searchParams.get("vendor");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState<
    "form" | "buyer" | "vendor" | "google" | null
  >(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function performLogin(
    targetEmail: string,
    targetPassword: string,
    mode: "form" | "buyer" | "vendor"
  ) {
    setErrorMsg(null);

    if (!isSupabaseConfigured()) {
      setErrorMsg(
        "Konfigurasi Supabase belum diisi di .env.local. Jalankan setup Supabase terlebih dahulu."
      );
      return;
    }

    setLoading(mode);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: targetEmail.trim(),
        password: targetPassword,
      });

      if (error || !data.user) {
        setErrorMsg(
          error?.message === "Invalid login credentials"
            ? "Email atau kata sandi salah."
            : error?.message ?? "Gagal masuk. Silakan coba lagi."
        );
        return;
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", data.user.id)
        .maybeSingle();

      const role = profile?.role ?? data.user.user_metadata?.role ?? "buyer";

      if (role === "vendor") {
        router.push("/vendor");
      } else if (nextPath && nextPath.startsWith("/") && !nextPath.startsWith("/vendor")) {
        router.push(nextPath);
      } else {
        router.push("/");
      }
      router.refresh();
    } catch {
      setErrorMsg("Terjadi gangguan jaringan. Silakan coba kembali.");
    } finally {
      setLoading(null);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void performLogin(email, password, "form");
  }

  async function handleGoogleLogin() {
    setErrorMsg(null);
    if (!isSupabaseConfigured()) {
      setErrorMsg(
        "Konfigurasi Supabase belum diisi di .env.local. Jalankan setup Supabase terlebih dahulu."
      );
      return;
    }
    setLoading("google");
    try {
      const supabase = createClient();
      const redirectTo = `${window.location.origin}${
        nextPath && nextPath.startsWith("/") ? nextPath : "/"
      }`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo },
      });
      if (error) {
        setErrorMsg(
          "Login Google belum diaktifkan di Supabase Auth Providers. Gunakan email atau akun Demo Juri."
        );
      }
    } catch {
      setErrorMsg("Gagal menghubungkan ke Google. Silakan coba lagi.");
    } finally {
      setLoading(null);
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
              src="/illustrations/street-food.svg"
              alt="Ilustrasi gerobak makanan keliling melayani pembeli"
              fill
              priority
              className="object-contain p-3"
            />
            <span className="absolute bottom-3 left-4 rounded-full bg-[#00AA13] px-3 py-1 text-[11px] font-black uppercase tracking-wide text-white shadow-sm">
              Teng-teng, gerobaknya datang!
            </span>
          </div>
          <div className="p-6 sm:p-8">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl bg-green-50 shadow-sm">
              <LogoMark className="h-10 w-10" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-[#0F172A]">
                Masuk ke Geroobag
              </h1>
              <p className="text-xs text-[#475569]">
                Lacak & panggil gerobak keliling Semarang
              </p>
            </div>
          </div>

          {reason === "ping" && (
            <div role="status" className="mb-5 rounded-2xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-[#065F46]">
              Masuk dulu ya, biar pedagang tahu siapa yang memanggil dan panggilan iseng bisa dicegah. Habis masuk kamu langsung kembali memanggil{vendorName ? <> <strong>{vendorName}</strong></> : " gerobaknya"}.
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
            >
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-sm font-medium text-[#0F172A]"
              >
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#475569]" />
                <input
                  id="login-email"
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
                htmlFor="login-password"
                className="mb-1.5 block text-sm font-medium text-[#0F172A]"
              >
                Kata Sandi
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#475569]" />
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  className="w-full rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] py-3 pl-10 pr-4 text-sm text-[#0F172A] outline-none transition-colors focus:border-[#00AA13] focus:bg-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading !== null}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#00AA13] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#00880F] disabled:opacity-60"
            >
              {loading === "form" && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              Masuk
            </button>

            <button
              type="button"
              disabled={loading !== null}
              onClick={() => void handleGoogleLogin()}
              className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-2xl border border-[#E2E8F0] bg-white px-4 py-3 text-sm font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC] disabled:opacity-60"
            >
              {loading === "google" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.2-1.4 3.6-5.5 3.6-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.1 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
                  />
                </svg>
              )}
              Masuk dengan Google (1-Ketuk)
            </button>
          </form>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-[#E2E8F0]" />
            <span className="text-xs font-medium text-[#475569]">
              Akses Cepat Juri ITC 9.0
            </span>
            <div className="h-px flex-1 bg-[#E2E8F0]" />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={loading !== null}
              onClick={() =>
                void performLogin(
                  DEMO_ACCOUNTS.buyer.email,
                  DEMO_ACCOUNTS.buyer.password,
                  "buyer"
                )
              }
              className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-sm font-semibold text-[#0F172A] transition-colors hover:border-[#00AA13] hover:bg-green-50 disabled:opacity-60"
            >
              {loading === "buyer" ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#00AA13]" />
              ) : (
                <ShoppingBag className="h-4 w-4 text-[#00AA13]" />
              )}
              <span>Demo Pembeli</span>
            </button>

            <button
              type="button"
              disabled={loading !== null}
              onClick={() =>
                void performLogin(
                  DEMO_ACCOUNTS.vendor.email,
                  DEMO_ACCOUNTS.vendor.password,
                  "vendor"
                )
              }
              className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-sm font-semibold text-[#0F172A] transition-colors hover:border-[#00AA13] hover:bg-green-50 disabled:opacity-60"
            >
              {loading === "vendor" ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#00AA13]" />
              ) : (
                <Store className="h-4 w-4 text-[#00AA13]" />
              )}
              <span>Demo Pedagang</span>
            </button>
          </div>

          <p className="mt-6 text-center text-sm text-[#475569]">
            Belum punya akun?{" "}
            <Link
              href="/register"
              className="font-semibold text-[#00AA13] hover:underline"
            >
              Daftar sekarang
            </Link>
          </p>
          </div>
        </div>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC]">
          <Loader2 className="h-6 w-6 animate-spin text-[#00AA13]" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
