import { useNavigate, useSearchParams } from "react-router";
import { AuthForm } from "@/components/ui/AuthForm";
import { Page } from "@/components/ui/Header";
import { safeNext, useUser } from "@/hooks/useAuth";
import { Navigate } from "react-router";

export default function SignIn() {
  const next = safeNext(useSearchParams()[0].get("next")), go = useNavigate(), user = useUser();
  if (user) return <Navigate to={next} replace />;
  return <Page><h1 className="pt-6 text-[2.8rem]">Welcome back</h1><div className="mt-5"><AuthForm start="in" next={next} onDone={() => go(next, { replace: true })} /></div></Page>;
}
