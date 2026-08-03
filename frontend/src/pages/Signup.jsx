import { Link, Navigate } from "react-router-dom";
import { motion } from "framer-motion";
import { MapPin, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { SIGNUP } from "@/constants/testIds";

// REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
function startGoogleAuth() {
  const redirectUrl = window.location.origin + "/";
  window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
}

export default function Signup() {
  const { user, loading } = useAuth();
  if (!loading && user) return <Navigate to="/" replace />;

  return (
    <div className="min-h-screen bg-[#FAFAF8] grid lg:grid-cols-5" data-testid={SIGNUP.page}>
      {/* Left panel — brand */}
      <aside className="lg:col-span-3 relative overflow-hidden border-b-2 lg:border-b-0 lg:border-r-2 border-[#171717]">
        <img
          src="https://images.pexels.com/photos/6288284/pexels-photo-6288284.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940"
          alt="Abstract map"
          className="absolute inset-0 h-full w-full object-cover opacity-40"
        />
        <div className="absolute inset-0 bg-[#FDE047]/60 mix-blend-multiply" />
        <div className="relative h-full p-8 lg:p-14 flex flex-col justify-between">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-md border-2 border-[#171717] bg-[#A7F3D0] shadow-[3px_3px_0_0_rgba(23,23,23,1)]">
              <MapPin className="h-5 w-5 text-[#171717]" strokeWidth={2.5} />
            </span>
            <span className="font-heading font-black tracking-tight text-2xl text-[#171717]">Nearby</span>
          </div>

          <motion.div
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }}
            className="max-w-xl"
          >
            <h1 className="font-heading font-black tracking-tighter text-5xl lg:text-6xl text-[#171717] leading-[0.9]">
              People &amp; places<br />
              <span className="italic font-medium">on your block.</span>
            </h1>
            <p className="mt-6 text-lg text-[#171717]/80 max-w-md">
              Nearby drops a pin on the coffee shops, parks and folks worth walking two minutes for.
            </p>
          </motion.div>

          <div className="hidden lg:flex items-center gap-4 text-sm text-[#171717]/70">
            <span className="inline-block h-2 w-2 rounded-full bg-[#171717]" />
            <span>No email, no phone. Just Google.</span>
          </div>
        </div>
      </aside>

      {/* Right panel — form */}
      <section className="lg:col-span-2 flex items-center justify-center p-8 lg:p-12">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.1 }}
          className="w-full max-w-sm"
        >
          <p className="text-sm uppercase tracking-[0.2em] text-[#171717]/60">Sign up</p>
          <h2 className="mt-3 font-heading font-black text-4xl text-[#171717] tracking-tight leading-tight">
            Make a Nearby account
          </h2>
          <p className="mt-3 text-[#171717]/70">Takes about six seconds.</p>

          <div className="mt-10 space-y-4">
            <Button
              data-testid={SIGNUP.googleButton}
              onClick={startGoogleAuth}
              className="w-full h-14 rounded-md bg-[#171717] text-white border-2 border-[#171717] shadow-[4px_4px_0_0_rgba(167,243,208,1)] hover:shadow-[6px_6px_0_0_rgba(167,243,208,1)] hover:-translate-y-0.5 [transition:transform_0.15s_ease,box-shadow_0.15s_ease] font-medium text-base"
            >
              <GoogleG />
              <span>Continue with Google</span>
              <ArrowRight className="ml-auto h-4 w-4" />
            </Button>

            <div className="relative py-3">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-[#171717]/20" />
              </div>
              <div className="relative flex justify-center text-xs uppercase tracking-widest">
                <span className="bg-[#FAFAF8] px-3 text-[#171717]/50">Fine print</span>
              </div>
            </div>

            <p className="text-xs text-[#171717]/60 leading-relaxed">
              By continuing you agree to be a decent human on Nearby. We store your Google name and email — nothing more.
            </p>
          </div>

          <p className="mt-10 text-sm text-[#171717]/70">
            Already have an account?{" "}
            <Link
              to="/login"
              data-testid={SIGNUP.loginLink}
              className="font-medium text-[#171717] underline underline-offset-4 decoration-2 decoration-[#A7F3D0] hover:decoration-[#171717]"
            >
              Sign in
            </Link>
          </p>
        </motion.div>
      </section>
    </div>
  );
}

function GoogleG() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
      <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.24 1.44-1.7 4.22-5.5 4.22-3.31 0-6.01-2.74-6.01-6.12S8.69 6.08 12 6.08c1.88 0 3.14.8 3.86 1.49l2.63-2.54C16.83 3.47 14.63 2.5 12 2.5 6.98 2.5 2.9 6.58 2.9 11.6S6.98 20.7 12 20.7c6.93 0 9.2-4.87 9.2-7.36 0-.5-.05-.88-.12-1.14H12z"/>
      <path fill="#FBBC05" d="M2.9 11.6c0-1.05.2-2.05.55-2.97l-2.6-2.02A9.3 9.3 0 0 0 0 11.6c0 1.5.36 2.92 1 4.17l2.6-2.02c-.44-.87-.7-1.87-.7-2.15z"/>
      <path fill="#34A853" d="M12 20.7c2.63 0 4.83-.87 6.43-2.36l-2.63-2.05c-.86.6-2.02 1.02-3.8 1.02-3.06 0-5.66-2.06-6.6-4.85l-2.7 2.08C4.29 18.62 7.87 20.7 12 20.7z"/>
      <path fill="#4285F4" d="M21.2 12.2c0-.5-.05-.88-.12-1.14H12v3.9h5.5c-.24 1.44-1.7 4.22-5.5 4.22"/>
    </svg>
  );
}
