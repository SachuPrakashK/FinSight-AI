import { z } from "zod";
export const languages = z.enum(["en", "ml", "hi", "ta"]);
export const linkToken = z.string().min(20).max(128);
const password = z.string().min(10).max(128);
export const credentials = z.object({
  email: z
    .string()
    .email()
    .transform((value) => value.toLowerCase()),
  password,
});
function passwordsMatch(data: { password: string; confirmPassword: string }) {
  return data.password === data.confirmPassword;
}
export const registration = credentials
  .extend({
    language: languages.default("en"),
    name: z.string().trim().min(2).max(80),
    confirmPassword: z.string(),
    termsAccepted: z.literal(true),
  })
  .refine(passwordsMatch);
export const resetPassword = z
  .object({ token: linkToken, password, confirmPassword: z.string() })
  .refine(passwordsMatch);
