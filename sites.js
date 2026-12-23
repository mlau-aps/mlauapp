// Alle M-Lau-sites i appen. Rækkefølgen styrer også genvejene ⌘1–⌘9.
// Gruppen "Hoved" vises altid i menuen. Grupper med more: true ligger under "Flere sites", som kan foldes ud.
module.exports = [
  { group: 'Hoved', items: [
    { id: 'indbakke', name: 'Index',         url: 'https://living.mlau.dk/admin/indbakke' },
    { id: 'portal',   name: 'Portal',        url: 'https://login.mlau.dk' },
    { id: 'drift',    name: 'Drift',         url: 'https://drift.mlau.dk' },
    { id: 'offer',    name: 'Offer',         url: 'https://offer.mlau.dk' },
    { id: 'living',   name: 'Living',        url: 'https://living.mlau.dk/admin' },
    { id: 'planing',  name: 'Planing',       url: 'https://planing.mlau.dk' },
    { id: 'moveout',  name: 'Moveout',       url: 'https://moveout.mlau.dk' },
    { id: 'radar',    name: 'Radar',         url: 'https://login.mlau.dk/radar' },
    { id: 'housingadmin', name: 'Housing',   url: 'https://login.mlauhousing.dk/admin' },
    { id: 'boligkort', name: 'Boligkort',    url: 'https://offer.mlau.dk/boligkort.php' },
    // kun: vises kun for den, der har adgangen på login.mlau.dk (siden selv er også låst)
    { id: 'finans',   name: 'Finans',        url: 'https://integration.mlau.dk/finans', kun: 'finans' },
  ]},
  { group: 'Strategi og data', more: true, items: [
    { id: 'omsaetning', name: 'Omsætning', url: 'https://drift.mlau.dk/omsaetning.php' },
    { id: 'strategitavle', name: 'Strategitavle', url: 'https://drift.mlau.dk/strategitavle.php' },
    { id: 'datarum',  name: 'Datarum',       url: 'https://login.mlau.dk/datarum' },
    { id: 'sandkasse', name: 'Sandkasse',    url: 'https://login.mlau.dk/sandkasse' },
  ]},
  { group: 'Kunder og lejere', more: true, items: [
    { id: 'lejerportal', name: 'Lejerportal', url: 'https://login.mlauhousing.dk' },
    { id: 'chat',     name: 'Chat',          url: 'https://chat.mlau.dk' },
    { id: 'rengoering', name: 'Rengøring',   url: 'https://planing.mlau.dk/#reng' },
    { id: 'rent',     name: 'Kundeside (rent)', url: 'https://rent.mlau.dk' },
    { id: 'onboarding', name: 'Onboarding',  url: 'https://onboarding.mlau.dk' },
    { id: 'hvileholmsvej', name: 'Hvileholmsvej', url: 'https://hvileholmsvej.mlau.dk' },
  ]},
  { group: 'Hjemmesider', more: true, items: [
    { id: 'mlauliving', name: 'mlauliving.dk', url: 'https://mlauliving.dk' },
    { id: 'redesign', name: 'Redesign',      url: 'https://redesign.mlau.dk' },
    { id: 'nomad',    name: 'Nomad Housing', url: 'https://nomadhousing.dk' },
    { id: 'kaf',      name: 'Kaf (RT 110)',  url: 'https://kaf.mlau.dk' },
  ]},
  { group: 'System', more: true, items: [
    { id: 'adgang',   name: 'Adgang',        url: 'https://login.mlau.dk/#people' },
    { id: 'integration', name: 'Integrationer', url: 'https://integration.mlau.dk' },
  ]},
];
