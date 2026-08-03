// Test IDs for the auth feature (Google sign-in via Emergent-managed OAuth).
// Keys camelCase, values kebab-case shaped as `<feature>-<element>`.

export const LOGIN = {
        page: 'login-page',
        googleButton: 'login-google-button',
        signupLink: 'login-signup-link',
        error: 'login-error',
};

export const SIGNUP = {
        page: 'signup-page',
        googleButton: 'signup-google-button',
        loginLink: 'signup-login-link',
        error: 'signup-error',
};

export const LOGOUT = {
        button: 'logout-button',
};

export const AUTH_CALLBACK = {
        loading: 'auth-callback-loading',
        error: 'auth-callback-error',
};
