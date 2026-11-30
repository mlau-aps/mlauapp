# M-Lau til Mac

Alle M-Lau-sites i én Mac-app (Electron). Sites redigeres i `sites.js`.

**Ny version:** hæv `version` i `package.json` og push til `main`. GitHub bygger appen på en Mac, signerer den ad hoc og udgiver den som release `vX.Y.Z` med `M-Lau-mac.zip`. Den installerede app tjekker releases hver 3. time og ved start, henter den nye version i baggrunden og viser "Ny version klar" nederst i sidebaren. Opdateringen installeres ved klik eller næste gang appen lukkes.

Repoet skal være offentligt, så appen kan hente releases uden adgangskode. Der ligger ingen hemmeligheder her – kun adresser på sitesene.
