import { ToastViewport } from "@/components/ui/Toast";
import {
  GoogleSessionProvider,
  RouterProvider,
  SettingsProvider,
  ToastProvider,
  useAppRouter,
} from "@/hooks/providers";
import { ScanWorkflowProvider } from "@/hooks/useScanWorkflow";
import { AppShell } from "@/components/navigation/AppShell";
import { HomePage } from "@/pages/HomePage";
import { ScanPage } from "@/pages/ScanPage";
import { ReviewPage } from "@/pages/ReviewPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { PrivacyPage } from "@/pages/PrivacyPage";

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
