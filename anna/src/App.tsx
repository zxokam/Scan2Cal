import { ToastViewport } from "@/components/ui/Toast";
import {
  GoogleSessionProvider,
  RouterProvider,
  SettingsProvider,
  ToastProvider,
  useAppRouter,
} from "@anna/hooks/providers";
import { ScanWorkflowProvider } from "@anna/hooks/useScanWorkflow";
import { AppShell } from "@anna/components/AppShell";
import { HomePage } from "@anna/pages/HomePage";
import { ScanPage } from "@anna/pages/ScanPage";
import { ReviewPage } from "@anna/pages/ReviewPage";
import { SettingsPage } from "@anna/pages/SettingsPage";
import { PrivacyPage } from "@anna/pages/PrivacyPage";

function ActiveRoute() {
  const { route } = useAppRouter();
  if (route === "/scan") return <ScanPage />;
  if (route === "/review") return <ReviewPage />;
  if (route === "/settings") return <SettingsPage />;
  if (route === "/privacy") return <PrivacyPage />;
  return <HomePage />;
}

export function App() {
  return (
    <RouterProvider>
      <SettingsProvider>
        <ToastProvider>
          <GoogleSessionProvider>
            <ScanWorkflowProvider>
              <AppShell>
                <ActiveRoute />
              </AppShell>
              <ToastViewport />
            </ScanWorkflowProvider>
          </GoogleSessionProvider>
        </ToastProvider>
      </SettingsProvider>
    </RouterProvider>
  );
}
