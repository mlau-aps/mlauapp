// Alle M-Lau-sites i appen. Rækkefølgen styrer også genvejene ⌘1–⌘9.
module.exports = [
  { group: 'Kerne', items: [
    { id: 'indbakke', name: 'Indbakke',      url: 'https://living.mlau.dk/admin/indbakke', icon: '✉' },
    { id: 'opgaver',  name: 'Opgaver',       url: 'https://living.mlau.dk/admin/opgaver',  icon: '☑' },
    { id: 'portal',   name: 'Portal',        url: 'https://login.mlau.dk',            icon: '◎' },
    { id: 'drift',    name: 'Drift',         url: 'https://drift.mlau.dk',            icon: '▤' },
    { id: 'offer',    name: 'Offer',         url: 'https://offer.mlau.dk',            icon: '✎' },
    { id: 'radar',    name: 'Radar',         url: 'https://login.mlau.dk/radar',      icon: '◉' },
    { id: 'datarum',  name: 'Datarum',       url: 'https://login.mlau.dk/datarum',    icon: '▣' },
    { id: 'sandkasse', name: 'Sandkasse',    url: 'https://login.mlau.dk/sandkasse',  icon: '◫' },
    { id: 'adgang',   name: 'Adgang',        url: 'https://login.mlau.dk/#people',    icon: '⚷' },
  ]},
  { group: 'Living', items: [
    { id: 'strategitavle', name: 'Strategitavle', url: 'https://drift.mlau.dk/strategitavle.php', icon: '▦' },
    { id: 'living',   name: 'Living (egen)', url: 'https://living.mlau.dk/admin',           icon: '⌂' },
    { id: 'mlauliving', name: 'mlauliving.dk', url: 'https://mlauliving.dk',          icon: '◇' },
    { id: 'redesign', name: 'Redesign',      url: 'https://redesign.mlau.dk',         icon: '✦' },
    { id: 'chat',     name: 'Chat',          url: 'https://chat.mlau.dk',             icon: '✉' },
  ]},
  { group: 'Rengøring', items: [
    { id: 'rengoering', name: 'Rengøring',     url: 'https://planing.mlau.dk/#reng',    icon: '🧹' },
    { id: 'rent',     name: 'Kundeside (rent)', url: 'https://rent.mlau.dk',          icon: '✧' },
  ]},
  { group: 'Drift & folk', items: [
    { id: 'planing',  name: 'Planing',       url: 'https://planing.mlau.dk',          icon: '⚒' },
    { id: 'moveout',  name: 'Moveout',       url: 'https://moveout.mlau.dk',          icon: '⇥' },
    { id: 'onboarding', name: 'Onboarding',  url: 'https://onboarding.mlau.dk',       icon: '☺' },
    { id: 'hvileholmsvej', name: 'Hvileholmsvej', url: 'https://hvileholmsvej.mlau.dk', icon: '✓' },
    { id: 'integration', name: 'Integrationer', url: 'https://integration.mlau.dk',   icon: '⇄' },
  ]},
  { group: 'Housing', items: [
    { id: 'housingadmin', name: 'Housing admin', url: 'https://login.mlauhousing.dk/admin', icon: '⌘' },
    { id: 'lejerportal',  name: 'Lejerportal',   url: 'https://login.mlauhousing.dk', icon: '⚿' },
  ]},
  { group: 'Andet', items: [
    { id: 'kaf',      name: 'Kaf (RT 110)',  url: 'https://kaf.mlau.dk',              icon: '☕' },
    { id: 'nomad',    name: 'Nomad Housing', url: 'https://nomadhousing.dk',          icon: '⛺' },
  ]},
];
