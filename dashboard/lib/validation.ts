export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateName(name: string): string | null {
  const n = name.trim();
  if (n.length < 2) return "Enter your full name";
  if (n.length > 80) return "Name is too long";
  return null;
}

export function validateEmail(email: string): string | null {
  const e = email.trim();
  if (!EMAIL_RE.test(e) || e.length > 254) return "Enter a valid email address";
  return null;
}

export function validatePassword(p: string): string | null {
  if (p.length < 8) return "Password must be at least 8 characters";
  if (p.length > 72) return "Password must be at most 72 characters";
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return "Password needs at least one letter and one number";
  return null;
}
