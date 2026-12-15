import { useSearchParams } from "react-router-dom";
import { AuthLayout, PasswordInput } from "./AuthLayout";
import { AuthForm } from "./AuthForm";
import { reset } from "./validation";
import { request } from "./api";
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  return (
    <AuthLayout title="reset">
      <AuthForm
        schema={reset}
        action="resetAction"
        submit={async (data) => {
          const token = params.get("token");
          if (!token) throw new Error("TOKEN_INVALID");
          await request("/auth/reset-password", { ...data, token });
          return "resetSuccess";
        }}
      >
        <PasswordInput newPassword />
        <PasswordInput name="confirmPassword" newPassword />
      </AuthForm>
    </AuthLayout>
  );
}
