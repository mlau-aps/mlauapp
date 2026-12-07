# M-Lau Desk (Mac)

Programmet hedder M-Lau Desk (december 2026). "Appen" er telefonappen til beboere og kunder. Filen hedder stadig `M-Lau.app` og app-navnet internt `M-Lau`, så opdateringer og login virker uændret.

Alle M-Lau-sites i én Mac-app (Electron). Sites redigeres i `sites.js`.

**Ny version:** hæv `version` i `package.json` og push til `main`. GitHub bygger appen på en Mac, signerer den ad hoc og udgiver den som release `vX.Y.Z` med `M-Lau-mac.zip`. Den installerede app tjekker releases hver 3. time og ved start, henter den nye version i baggrunden og viser "Ny version klar" nederst i sidebaren. Opdateringen installeres ved klik eller næste gang appen lukkes.

Repoet skal være offentligt, så appen kan hente releases uden adgangskode. Der ligger ingen hemmeligheder her – kun adresser på sitesene.
