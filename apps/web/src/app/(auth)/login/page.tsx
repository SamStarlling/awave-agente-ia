import { AuthForm } from "../auth-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  const { erro } = await searchParams;
  const notice =
    erro === "confirmacao"
      ? "Não foi possível entrar pelo link de confirmação. Se o e-mail já foi confirmado, entre com sua senha."
      : undefined;

  return <AuthForm mode="login" notice={notice} />;
}
