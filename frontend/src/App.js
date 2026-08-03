import "@/App.css";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { Toaster } from "sonner";
import { AuthProvider } from "@/context/AuthContext";
import Signup from "@/pages/Signup";
import Login from "@/pages/Login";
import Home from "@/pages/Home";
import AuthCallback from "@/pages/AuthCallback";
import SharePage from "@/pages/SharePage";

function AppRouter() {
  const location = useLocation();
  // Handle Emergent OAuth callback: session_id lives in URL hash fragment.
  // Detect during render (not in useEffect) to avoid race conditions with
  // ProtectedRoute / AuthProvider fetching /api/auth/me before the exchange.
  if (location.hash?.includes("session_id=")) {
    return <AuthCallback />;
  }
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/s/:id" element={<SharePage />} />
      <Route path="*" element={<Home />} />
    </Routes>
  );
}

export default function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <AuthProvider>
          <AppRouter />
          <Toaster
            position="top-right"
            toastOptions={{
              style: {
                border: "2px solid #171717",
                borderRadius: "6px",
                background: "#FAFAF8",
                color: "#171717",
                boxShadow: "4px 4px 0 0 rgba(23,23,23,1)",
                fontFamily: "'Satoshi', system-ui, sans-serif",
              },
            }}
          />
        </AuthProvider>
      </BrowserRouter>
    </div>
  );
}
