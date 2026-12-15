import { useSearchParams } from "react-router-dom";
import { AuthLayout, EmailInput } from "./AuthLayout";
import { AuthForm } from "./AuthForm";
import { emailForm, empty } from "./validation";
import { request } from "./api";
export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get("token");
  return (
    <AuthLayout title="verify">
      {token && (
        <AuthForm
          schema={empty}
          action="verifyAction"
          submit={async () => {
            await request("/auth/verify-email", { token });
            return "verifySuccess";
          }}
        />
      )}
      <AuthForm
        schema={emailForm}
        action="resendVerification"
        submit={async (data) => {
          await request("/auth/resend-verification", data);
          return "resendSuccess";
        }}
      >
        <EmailInput />
      </AuthForm>
    </AuthLayout>
  );
}
