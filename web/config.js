// Fill these two values after deploying (see README.md, steps 3 and 4).
// Neither is a secret: the client ID is public by design, and the script checks every request itself.
window.SANTA_CONFIG = {
  // The web app address from Apps Script: Deploy > Manage deployments > Web app URL (ends in /exec)
  apiUrl: 'https://script.google.com/macros/s/PASTE-DEPLOYMENT-ID/exec',
  // The OAuth client ID from Google Cloud Console > APIs & Services > Credentials (Web application)
  googleClientId: 'PASTE-CLIENT-ID.apps.googleusercontent.com'
};
