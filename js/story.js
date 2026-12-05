// Zombie_Apocalypse — the story. Maple Hollow, Saturday, November 8. A normal morning — until noon.
// At 12:00 every phone and TV in town goes off: a man has collapsed at the Quick Stop after eating one of Raj's
// grill burgers. The meat was laced with a mixture of radium and CO2. Gary got back up. He bit Raj. Raj got back up...
// Chapters move on as you do things; notes found in drawers and on bodies tell the rest.
import './storycine.js';   // [design] the cinematics: letterbox, chapter cards, place stamps, paper notes, radio captions (looks only)
export const NOTES = {
  em: { title: 'A note on the fridge', text: 'Sam —\n\nTook the kids to my sister\'s in Ridgefield for the weekend. Back Sunday night.\n\nThere\'s lasagne in the freezer. Eat something that isn\'t a Quick Stop burger, please.\n\nLove you.\n\n— Em' },
  dale1: { title: 'Taped to the pickup\'s window', text: 'Linda walked down to the Quick Stop for burgers at half eleven. Then the TV went crazy.\n\nI\'m going to get her. Keys are on me.\n\nTruck\'s dry — the gas can\'s in the Hendersons\' shed, {HEND}, for safekeeping.\n\nIf I\'m not back in an hour, God help whoever reads this.\n\n— Dale Miller, 68 Main' },
  dale2: { title: 'In Dale\'s shirt pocket', text: 'Found her. Too late.\n\nShe was behind the counter with Raj. She didn\'t know me.\n\nShe got my hand before I —\n\nI can feel it. It\'s cold and it\'s spreading. If somebody finds this: the gas is in the Hendersons\' shed, {HEND}. Take the truck. Get out.' },
  police: { title: 'Patrol log, Unit 14', text: '1203 — Call: male collapsed, Quick Stop, Main & Maple. Reported "convulsing."\n1211 — On scene. Subject DECEASED per bystanders. Subject is NOT deceased. Subject biting.\n1219 — Ofc. Pratt bitten, R forearm. Transported.\n1302 — Pratt deceased 1251. Pratt not deceased 1258.\n1340 — County orders quarantine. Fence going up on all roads.\n1415 — Told to hold the roadblock. Nobody in, nobody out.\n1630 — Out of ammo. Radio\'s quiet. I\'m going home.' },
  ambulance: { title: 'Patient care report', text: 'PT: male, 50s ("Gary"). Ingested ground beef, Quick Stop grill, approx 1130.\nSeizure, hyperthermia 106.2. Skin grey. Pupils fixed.\nTime of death: 12:41.\n\nPatient reanimated 12:58. Bit my partner.\n\nThe blood glows under the UV lamp. That isn\'t possible.\n\nDO NOT TRANSPORT.\nDO NOT TRANSPORT.' },
  kid: { title: 'A crayon drawing', text: '[A house. A stick family. One of them is coloured grey, with red around its mouth.]\n\nDADDY ATE A BURGER\nNOW HES SICK\nMOMMY SAYS DONT GO IN THERE\nI AM BEING BRAVE' },
  leaflet: { title: 'Leaflet: by order of the Governor', text: 'NOTICE\n\nMAPLE HOLLOW IS UNDER QUARANTINE.\n\nA contaminated food product has caused a serious outbreak of illness. Do NOT eat ground beef bought in Maple County.\n\nRemain in your homes. Do not approach the perimeter fence. Persons attempting to cross the perimeter will be fired upon.\n\nRelief supplies will be delivered.\n\n[The supplies never came.]' },
  raj: { title: 'Behind the Quick Stop counter', text: 'To whoever:\n\nThe meat came in this morning off a truck I\'d never seen before. No labels. Half the price. I said yes.\n\nGary was my first customer. Linda was my second.\n\nIt bit me. I locked the back. I can feel it in my arm.\n\nIf you\'re reading this I didn\'t make it. I\'m sorry. I\'m so sorry.\n\n— Raj' },
};
export const RADIO = [
  [0.0, '*static*'],
  [1.6, '"...this is the National Guard, Route 9 checkpoint, repeating on all bands..."'],
  [5.6, '"...the town of Maple Hollow is under emergency quarantine. A contaminated food product — do not approach the sick..."'],
  [9.8, '"...a rescue helicopter will land at the crossroads of Main Street and Maple Avenue at 0200 hours Monday — the night after tomorrow..."'],   // [fix100] the first flight is Monday 02:00, not tonight
  [14.2, '"...it will wait on the ground for ONE minute. One minute. Anyone not aboard will be left behind..."'],
  [19.0, '"...repeat: Main and Maple, 0200 Monday. Do not bring anyone who has been bitten. We will not wait..."'],
  [23.2, '"...if you miss it, there will be ONE more — the last flight — same place, 0200 Tuesday. After that, nothing..."'],   // [fix100] what heliMissed refers to
  [27.0, '*static*'],
];
// what you're doing now, for each chapter (main.js adds the checklist and the countdown)
export const CHAPTERS = [
  { title: 'IT BEGINS', goal: 'Get home. The <b>radio in the kitchen</b> — find out what\'s going on.' },
  { title: 'SUPPLIES', goal: 'Get ready for the night: a <b>weapon</b>, <b>food</b> and <b>water</b>. Search kitchens, pantries, garages — before dark.' },
  { title: 'THE NIGHT', goal: 'Survive until <b>Monday 02:00</b>. Then be at the <b>crossroads of Main &amp; Maple</b>.' },
  { title: 'THE HELICOPTER', goal: 'The helicopter is coming to <b>Main &amp; Maple</b>. It waits <b>one minute</b>. Get in — <b>E</b>.' },
];
// the tutorial for a first run: one thing at a time on the quiet Saturday morning, each step waits for you to do it
// (id: what main.js listens for; keys: shown as keycaps; text: one short line)
export const TUTORIAL = [
  { id: 'look', title: 'LOOK AROUND', keys: ['Right-drag'], text: 'Hold the <b>right mouse button</b> and drag to turn the camera.' },
  { id: 'walk', title: 'WALK', keys: ['W', 'A', 'S', 'D'], text: 'Walk around your house. You go the way the camera faces.' },
  { id: 'sprint', title: 'RUN', keys: ['Shift'], text: 'Hold <b>Shift</b> while you walk to run. Running tires you out — and they hear it.' },
  { id: 'crouch', title: 'CROUCH', keys: ['C'], text: 'Press <b>C</b> to crouch: quiet, and harder to see. Press it again to stand up.' },
  { id: 'jump', title: 'JUMP & CLIMB', keys: ['Space'], text: 'Press <b>Space</b> to jump. Near a fence, a hedge or a ledge, it vaults or climbs over.' },
  { id: 'view', title: 'CHANGE VIEW', keys: ['V'], text: 'Press <b>V</b> to switch between first and third person. Pick the one you like.' },
  { id: 'door', title: 'OPEN A DOOR', keys: ['E'], text: 'Walk up to a door and press <b>E</b>. Your hand takes the handle. Close doors behind you later — they slow the dead down.' },
  { id: 'search', title: 'SEARCH', keys: ['E'], text: 'Find a <b>cupboard, drawer or the fridge</b> and press <b>E</b> to search it. What you find goes into your backpack.' },
  { id: 'bag', title: 'YOUR BACKPACK', keys: ['Tab'], text: 'Press <b>Tab</b>: you swing your backpack round and open it. Everything you carry is in there.' },
  { id: 'eat', title: 'EAT OR DRINK', keys: ['Tab'], text: 'In the backpack, press <b>Eat</b> or <b>Drink</b> on something. Food and water keep you going.' },
  { id: 'phone', title: 'YOUR PHONE', keys: ['T'], text: 'Press <b>T</b> for your phone. Open <b>Messages</b> and text Mom or Ben.' },
  { id: 'attack', title: 'FIGHT', keys: ['Click'], text: 'Click to swing at the air — nobody\'s around. Later: aim at the cursor, <b>quick right-click</b> to shove.' },
];
// short tips, each shown once, at the moment it matters
export const TIPS = {
  zombie: { title: 'ONE OF THEM', keys: ['Click'], text: 'Aim for the <b>head</b> — only that puts them down for good. Or don\'t fight: run, and close doors behind you.' },
  grab: { title: 'GRABBED!', keys: ['Space'], text: 'Mash <b>Space</b> as fast as you can to break free before it bites.' },
  night: { title: 'NIGHT', keys: ['F'], text: 'Press <b>F</b> for your flashlight. It helps you see — and helps them see you.' },
  checkpoint: { title: 'CHECKPOINT', keys: [], text: 'Your run was just <b>saved</b>. If you die, you can retry from here.' },
  bleed: { title: 'BLEEDING', keys: ['Q'], text: 'You\'re bleeding. Press <b>Q</b> to bandage it — or open the backpack and use a bandage.' },
  hungry: { title: 'HUNGRY', keys: ['Tab'], text: 'Open your backpack with <b>Tab</b> and eat something before you get weak.' },
  weapon: { title: 'A WEAPON', keys: ['2'], text: 'It\'s in your hand. Press <b>1</b> for fists, <b>2</b> to switch weapons — the rest ride on your backpack.' },
};

// [content] ---------------------------------------------------------------- RADIO SIDE JOBS (js/events.js runs them)
// Every map gets the same three kinds of job, written for the place: FETCH (get a thing from A, bring it to somebody at
// B), FIX (get the spare parts from A, mend the machine at B), CLEAR (put down the dead at a place so the people hiding
// there can get out). Places: { spot: map spot key } · { house: 'name' | [x, z] } (a building) · { porch: [x, z] } (the
// front door of the house at x, z) · { cont: kind } (a searchable container of that kind) · { at: [x, z] } · plus
// off: [dx, dz] to shift it. who: the person on the radio; fem: a woman's voice. reward: { zlux, items: [[id, n]] }.
export const SIDE = {
  maple: [
    { id: 'insulin', kind: 'fetch', title: 'RUTH\'S INSULIN', who: 'Ruth Okafor', fem: true, item: 'the insulin cooler', model: 'cooler',
      radio: 'Is anybody out there? This is Ruth Okafor, on Maple Avenue. Dennis is diabetic and we\'re out of insulin. There\'s a cooler of it by the pharmacy shelf in the Quick Stop. Please.',
      from: { cont: 'pharmacy', label: 'the Quick Stop pharmacy' }, to: { porch: [17, 42], label: 'Ruth\'s porch, Maple Ave' },
      thanks: 'Oh, thank God. Dennis — it\'s here! Take this. It\'s everything we\'ve got.', reward: { zlux: 60, items: [['medkit', 1]] } },
    { id: 'generator', kind: 'fix', title: 'THE KOWALSKIS\' GENERATOR', who: 'Pete Kowalski', item: 'the spare parts toolbox', model: 'toolbox', machine: 'generator', machineName: 'the generator',
      radio: 'Pete Kowalski here, west end of Main Street. The power\'s out and my wife\'s oxygen machine needs it. Generator\'s in my front yard, the spark plug\'s shot. There\'s a toolbox with spares in the garage by Main.',
      from: { house: [-35.05, -21.85], label: 'the garage on Main St' }, to: { yard: [-68, 17], label: 'the Kowalskis\' front yard' },
      thanks: 'That\'s it — she\'s running! Here, for your trouble. And keep your head down.', reward: { zlux: 50, items: [['battery', 3], ['bandage', 2]] } },
    { id: 'clear', kind: 'clear', title: 'THE CHURCH STEPS', who: 'Pastor Hale', n: 7,
      radio: 'This is Pastor Hale. We\'ve got eleven people hiding with us at the south end of Maple Avenue and the dead are all over the street. If anybody can shoot — please, clear them out.',
      at: { at: [0, -78], label: 'the south end of Maple Ave' },
      thanks: 'They\'re down. God bless you. We left a little something out for you — it\'s yours.', reward: { zlux: 70, items: [['ammo9', 12], ['water', 2]] } },
  ],
  desert: [
    { id: 'fever', kind: 'fetch', title: 'FATHER TOMÁS\'S FEVER', who: 'Inés', fem: true, item: 'the clinic\'s antibiotics', model: 'medcase',
      radio: 'Hola? Is this working? It\'s Inés at the chapel. Father Tomás has a terrible fever — it\'s not the bite, he cut his hand. The clinic has antibiotics in a red case. Please bring them.',
      from: { spot: 'clinic', label: 'the clinic' }, to: { porch: [-6, -30], label: 'the chapel door' },
      thanks: 'Gracias, gracias! God sent you. Take this — the collection box. He\'d want you to have it.', reward: { zlux: 55, items: [['water', 2], ['pills', 1]] } },
    { id: 'pump', kind: 'fix', title: 'THE WATER TOWER PUMP', who: 'Rafi', item: 'Rafi\'s toolbox', model: 'toolbox', machine: 'generator', machineName: 'the pump motor',
      radio: 'Rafi here, from the garage. The pump under the water tower quit and half the village is drinking from the poisoned well. My toolbox is in the garage. I can\'t walk — somebody fix that pump.',
      from: { house: 'Rafi\'s garage', label: 'Rafi\'s garage' }, to: { spot: 'waterTower', off: [3, 3], label: 'the water tower' },
      thanks: 'I can hear it from here! Clean water. You\'re a good one. Here — I was saving this.', reward: { zlux: 50, items: [['shells', 6]] } },
    { id: 'market', kind: 'clear', title: 'MARKET DAY', who: 'Amira', fem: true, n: 7,
      radio: 'It\'s Amira. I\'m on the roof of my stall with two children. The market is full of them. Please — somebody clear the square so we can get down.',
      at: { spot: 'market', label: 'the market' },
      thanks: 'They\'re all down! We\'re coming down now. Here, take what\'s in the cash box.', reward: { zlux: 70, items: [['dates', 3], ['bandage', 2]] } },
  ],
  prison: [
    { id: 'insulin', kind: 'fetch', title: 'INSULIN FOR CELL 14', who: 'Nurse Reyes', fem: true, item: 'the insulin cooler', model: 'cooler',
      radio: 'Infirmary to anyone with a radio. Nurse Reyes. I\'ve got an inmate going into a diabetic coma. The insulin\'s in the walk-in cooler off the dining hall. Bring it to the infirmary. Please hurry.',
      from: { house: 'walk-in cooler', label: 'the walk-in cooler' }, to: { spot: 'infirmary', label: 'the infirmary' },
      thanks: 'You got it! He\'s going to make it. Here — from the drug cabinet. Don\'t tell the warden.', reward: { zlux: 55, items: [['antibiotics', 1], ['bandage', 2]] } },
    { id: 'floods', kind: 'fix', title: 'LIGHTS IN THE YARD', who: 'Sgt. Holt', item: 'the shop\'s toolbox', model: 'toolbox', machine: 'generator', machineName: 'the yard generator',
      radio: 'Sergeant Holt, tower two. The yard generator\'s down and it\'ll be pitch black in the yard tonight. Spare parts are in the vocational shop. Get that thing running and I\'ll cover you from up here.',
      from: { house: 'Vocational Shop', label: 'the vocational shop' }, to: { spot: 'yard', off: [-14, -8], label: 'the yard' },
      thanks: 'Lights! Good work. Grab what\'s in the locker by the gate — I\'ll radio it open.', reward: { zlux: 50, items: [['ammo9', 10]] } },
    { id: 'helipad', kind: 'clear', title: 'THE HELIPAD', who: 'Officer Kane', n: 7,
      radio: 'Kane, gatehouse. The dead are all over the helipad and nothing can land there. Clear that pad and I\'ll make it worth your while.',
      at: { spot: 'helipad', label: 'the helipad' },
      thanks: 'Pad\'s clear. Nice shooting. Here, from the armoury.', reward: { zlux: 70, items: [['ammo9', 14], ['bandage', 1]] } },
  ],
  jungle: [
    { id: 'antivenom', kind: 'fetch', title: 'SNAKEBITE', who: 'Ranger Luz', fem: true, item: 'the antivenom case', model: 'medcase',
      radio: 'Ranger station to anyone. It\'s Luz. Not a zombie — a fer-de-lance got my partner. The antivenom is in a red case at the lab hut. Bring it to the ranger station. Fast.',
      from: { house: 'the lab hut', label: 'the lab hut' }, to: { spot: 'ranger', label: 'the ranger station' },
      thanks: 'Ay, gracias! His leg\'s going black — this will save him. Take this, take it.', reward: { zlux: 55, items: [['medkit', 1]] } },
    { id: 'dockpump', kind: 'fix', title: 'THE DOCK PUMP', who: 'Skipper Hugo', item: 'the supply hut toolbox', model: 'toolbox', machine: 'generator', machineName: 'the fuel pump',
      radio: 'Hugo, at the dock. The fuel pump\'s seized and the boat can\'t take on diesel. Toolbox is in the supply hut by the camp. Fix it and I\'ll pay you.',
      from: { house: 'the supply hut', label: 'the supply hut' }, to: { spot: 'dock', off: [-4, -6], label: 'the dock' },
      thanks: 'Pumping! The boat lives. Here — as promised.', reward: { zlux: 50, items: [['rifleAmmo', 5]] } },
    { id: 'ruins', kind: 'clear', title: 'THE RUINS', who: 'Dr. Ruiz', fem: true, n: 6,
      radio: 'Doctora Ruiz. My students are hiding in the ruins and the dead have them surrounded. Please — clear the ruins.',
      at: { spot: 'ruins', label: 'the ruins' },
      thanks: 'They\'re safe! You saved them. Take our supplies — we\'ll manage.', reward: { zlux: 70, items: [['bar', 3], ['bandage', 2]] } },
  ],
  stadium: [
    { id: 'insulin', kind: 'fetch', title: 'A BOY IN THE CAR PARK', who: 'Gemma', fem: true, item: 'the insulin cooler', model: 'cooler',
      radio: 'Hello? It\'s Gemma, I\'m in the car park with my son. He\'s type one and his pen\'s empty. The first aid room has insulin in a cool bag. Please, bring it to the car park.',
      from: { house: 'FIRST AID', label: 'the first aid room' }, to: { spot: 'carPark', off: [4, -3], label: 'the car park' },
      thanks: 'Thank you, thank you! He\'s going to be fine. Please take this — I don\'t need it.', reward: { zlux: 55, items: [['juice', 2], ['bandage', 1]] } },
    { id: 'tvgen', kind: 'fix', title: 'ON AIR', who: 'Phil', item: 'the maintenance toolbox', model: 'toolbox', machine: 'generator', machineName: 'the TV truck generator',
      radio: 'Phil, from the TV crew. Our generator\'s dead and we can\'t broadcast the warning. Tools are in the maintenance shed. Get it running and the whole city hears.',
      from: { house: 'MAINTENANCE', label: 'the maintenance shed' }, to: { spot: 'tvTrucks', off: [4, 4], label: 'the TV trucks' },
      thanks: 'We\'re on air! You just warned a million people. Take this.', reward: { zlux: 50, items: [['battery', 3], ['bar', 2]] } },
    { id: 'plaza', kind: 'clear', title: 'THE STATUE', who: 'Steward Danny', n: 7,
      radio: 'Danny, a steward. There\'s fans hiding in the programme hut and the plaza\'s crawling with them. Clear the plaza by the statue.',
      at: { spot: 'statue', label: 'the plaza by the statue' },
      thanks: 'All clear! Legend. Here — from the ticket office till.', reward: { zlux: 70, items: [['soda', 2], ['ammo9', 8]] } },
  ],
};
// where the supply planes drop on each map (open ground, open sky)
export const DROP_ZONES = {
  maple: [[0, -62], [-58, 0], [58, 0], [0, 58], [-30, 1], [30, -1], [1, 76]],
  desert: [[-4, 2], [0, 40], [60, -40], [-40, 50], [92, -30]],
  prison: [[0, 30], [80, 130], [-20, 30], [30, 20]],
  jungle: [[56, 92], [-68, -30], [-84, 60], [20, 60]],
  stadium: [[0, 0], [0, 84], [-20, -20], [25, 20]],
};
// survivors calling from car roofs: names (women first half, men second)
export const SURVIVOR_NAMES = { f: ['Maria', 'Jenna', 'Priya', 'Rosa', 'Leila', 'Chloe'], m: ['Dev', 'Marcus', 'Nico', 'Tariq', 'Ramón', 'Liam'] };
