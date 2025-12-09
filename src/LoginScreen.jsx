import React from "react";
import { useAuth } from "react-oidc-context";

export default function LoginScreen() {
  const auth = useAuth();
  const goLogin = () => auth.signinRedirect();

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#d71920]">
      <div className="w-[420px] max-w-[92vw] rounded-2xl bg-white shadow-lg p-6">
        <div className="flex flex-col items-center gap-3">
          <img
            src="/logo-metro-1.png"
            alt="Metro de Santiago"
            className="h-16 w-16 object-contain"
          />

          <div className="mt-2 text-center">
            <div className="font-medium text-black">Bienvenida / Bienvenido</div>
            <div className="text-xs text-slate-500">Para ingresar a la plataforma</div>
          </div>

          <button
            onClick={goLogin}
            className="mt-3 w-full rounded-lg bg-[#a90f14] text-white py-2 font-medium hover:bg-[#8f0d12] transition"
          >
            Ingresar
          </button>
        </div>
      </div>
    </div>
  );
}
