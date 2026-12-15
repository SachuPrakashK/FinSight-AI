import { z } from "zod";
export const emailForm = z.object({ email: z.string().trim().email("badEmail") });
const password = z.string().min(10, "badPassword").max(128, "badPassword");
export const credentials = emailForm.extend({ password });
const pair = { password, confirmPassword: z.string() };
function matches(data: { password: string; confirmPassword: string }) {
  return data.password === data.confirmPassword;
}
const mismatch = { message: "mismatch", path: ["confirmPassword"] };
export const registration = credentials
  .extend({
    ...pair,
    name: z.string().trim().min(2, "badName").max(80, "badName"),
    termsAccepted: z.boolean().refine(Boolean, "accept"),
  })
  .refine(matches, mismatch);
export const reset = z.object(pair).refine(matches, mismatch);
export const codeForm = z.object({ code: z.string().regex(/^\d{6}$/, "CODE_INVALID") });
export const recoveryForm = z.object({ code: z.string().regex(/^[\da-f]{10}$/i, "CODE_INVALID") });
export const empty = z.object({});
