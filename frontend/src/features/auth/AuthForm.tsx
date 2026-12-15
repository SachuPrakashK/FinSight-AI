import { useState, type ReactNode } from "react";
import { FormProvider, useForm, type FieldValues } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ZodType } from "zod";
import { useTranslation } from "react-i18next";
import { AuthError, AuthSubmitButton } from "./AuthLayout";
interface Props<T extends FieldValues> {
  schema: ZodType<T>;
  submit: (data: T) => Promise<void | string>;
  action: string;
  children?: ReactNode;
}
export function AuthForm<T extends FieldValues>({ schema, submit, action, children }: Props<T>) {
  const { t } = useTranslation();
  const form = useForm<T>({ resolver: zodResolver(schema) });
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");
  const validation = Object.values(form.formState.errors)[0]?.message;
  const onSubmit = form.handleSubmit(
    async (data) => {
      setSuccess("");
      setError("");
      try {
        const message = await submit(data);
        if (message) {
          setSuccess(message);
          form.reset();
        }
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "error");
      }
    },
    () => setSuccess(""),
  );
  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={onSubmit}>
        {children}
        <AuthError code={typeof validation === "string" ? validation : error} />
        {success && (
          <p role="status" className="auth-message">
            {t("auth." + success)}
          </p>
        )}
        <AuthSubmitButton label={action} />
      </form>
    </FormProvider>
  );
}
