"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { safeNextPath } from "@/lib/safe-redirect";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AuthFormState = {
  error?: string;
  message?: string;
  fieldErrors?: { email?: string; password?: string };
};

const emailSchema = z.email("Enter a valid email address.");
const passwordSchema = z.string().min(8, "Use at least 8 characters.").max(72, "Use at most 72 characters.");

const schemas = {
  signin: z.object({ email: emailSchema, password: z.string().min(1, "Enter your password.") }),
  signup: z.object({ email: emailSchema, password: passwordSchema }),
  magic: z.object({ email: emailSchema }),
} as const;

async function getOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function authenticate(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const mode = String(formData.get("mode") ?? "signin");
  if (mode !== "signin" && mode !== "signup" && mode !== "magic") {
    return { error: "Something went wrong. Please try again." };
  }
  const next = safeNextPath(String(formData.get("next") ?? ""));

  const parsed = schemas[mode].safeParse({
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    password: formData.get("password") ?? "",
  });
  if (!parsed.success) {
    const fieldErrors: NonNullable<AuthFormState["fieldErrors"]> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if ((key === "email" || key === "password") && !fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return { fieldErrors };
  }
  const { email } = parsed.data;
  const rawPassword = formData.get("password");
  const password = typeof rawPassword === "string" ? rawPassword : "";

  const supabase = await createSupabaseServerClient();
  const emailRedirectTo = `${await getOrigin()}/auth/callback?next=${encodeURIComponent(next)}`;

  if (mode === "signin") {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: "Incorrect email or password." };
    redirect(next);
  }

  if (mode === "signup") {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo },
    });
    if (error) return { error: "We couldn't create that account. Try signing in instead." };
    if (data.session) redirect(next);
    return { message: "Check your email to confirm your account." };
  }

  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo } });
  if (error) return { error: "We couldn't send a link right now. Please try again shortly." };
  return { message: "Magic link sent. Check your email." };
}
