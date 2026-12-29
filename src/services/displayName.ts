/** Nome público amigável: e-mail nunca aparece como nome de usuário. */

export function isEmailLike(value: string | null | undefined): boolean {
  const clean = (value ?? "").trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) || clean.includes("@");
}

/** "marcelo.nogueira123@gmail.com" -> "Marcelo Nogueira" */
export function nameFromEmail(email: string | null | undefined): string {
  const local = (email ?? "").trim().split("@")[0] ?? "";
  const parts = local
    .replace(/[0-9]+/g, " ")
    .split(/[._\-+]+/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 2)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase());
  return parts.join(" ").slice(0, 40);
}

/**
 * Nome para mostrar/gravar publicamente.
 * Prioridade: nome escolhido (se não for e-mail) > nome derivado do
 * e-mail > "Caçador". Conta Google com nome real usa esse nome.
 */
export function friendlyDisplayName(
  name: string | null | undefined,
  email?: string | null,
  uid?: string
): string {
  const clean = (name ?? "").trim();
  if (clean && !isEmailLike(clean)) return clean.slice(0, 80);
  const fromName = isEmailLike(clean) ? nameFromEmail(clean) : "";
  if (fromName) return fromName;
  const fromEmail = nameFromEmail(email);
  if (fromEmail) return fromEmail;
  return uid ? `Caçador #${uid.slice(0, 6)}` : "Caçador";
}

/** A pessoa ainda não escolheu nome (vazio ou igual ao e-mail)? */
export function needsUsernameChoice(
  name: string | null | undefined,
  email?: string | null
): boolean {
  const clean = (name ?? "").trim();
  if (!clean || isEmailLike(clean)) return true;
  return !!email && clean.toLowerCase() === email.trim().toLowerCase();
}

/**
 * Nome realmente escolhido pela pessoa (ou nome da conta Google).
 * Nome derivado do e-mail NÃO conta como escolhido.
 */
export function hasChosenUsername(opts: {
  username?: string | null;
  publicName?: string | null;
  authName?: string | null;
  email?: string | null;
  usernameChosen?: boolean;
  isGoogle?: boolean;
}): boolean {
  if (opts.usernameChosen === true) return true;
  const derived = nameFromEmail(opts.email).toLowerCase();
  const candidates = [opts.username, opts.publicName];
  for (const candidate of candidates) {
    const clean = (candidate ?? "").trim();
    if (clean && !isEmailLike(clean) && clean.toLowerCase() !== derived) return true;
  }
  const auth = (opts.authName ?? "").trim();
  if (opts.isGoogle && auth && !isEmailLike(auth)) return true;
  return false;
}
