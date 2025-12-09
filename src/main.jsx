import React from "react";
import ReactDOM from "react-dom/client";
import { AuthProvider } from "react-oidc-context";
import { WebStorageStateStore, InMemoryWebStorage } from "oidc-client-ts";
import App from "./App.jsx";
import "./index.css";

const issuer = "https://cognito-idp.us-east-2.amazonaws.com/us-east-2_C7DIduqHc";

const cognitoAuthConfig = {
  authority: issuer,
  client_id: "1tgpuqqe8roujorei4275u08kc",
  redirect_uri: "https://feature-develop.dnw6g44f1mlst.amplifyapp.com/",
  response_type: "code",
  scope: "openid email profile default-m2m-resource-server-lrks4g/read",
  automaticSilentRenew: false,
  userStore: new WebStorageStateStore({ store: new InMemoryWebStorage() }),
};


ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <AuthProvider 
      {...cognitoAuthConfig}
      onSigninCallback={() => {
        const url = window.location.origin + window.location.pathname;
        window.history.replaceState({}, document.title, url);
      }}
    >
      <App />
    </AuthProvider>
  </React.StrictMode>
);