// Editable NSUT "Did You Know? / Things You Should Know" campus guide & timings.
// Update CAMPUS_TIMINGS or CAMPUS_TIPS anytime without touching main.js!

export const CAMPUS_TIMINGS = {
  library: {
    weekdays: 'Mon–Fri: 9:30 AM – 8:30 PM',
    saturday: 'Sat: 10:00 AM – 5:30 PM',
    offDays: 'Closed: Sundays & Gazetted Holidays',
    note: 'Extended evening hours usually apply during mid-sem & end-sem exams (check UMS / Library noticeboard).'
  },
  gym: {
    morning: 'Morning: 6:00 AM – 9:00 AM',
    evening: 'Evening: 4:00 PM – 8:00 PM',
    offDays: 'Closed: Sundays & University Holidays',
    note: 'Two campus gyms: ground floor below Central Library & Sports Complex Gym (below Indoor Hall).'
  }
};

export const TIP_CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'safety', label: 'Safety' },
  { id: 'food', label: 'Food' },
  { id: 'timings', label: 'Timings' },
  { id: 'hidden', label: 'Hidden' }
];

export const CAMPUS_TIPS = [
  {
    id: 'monkey-zone',
    category: 'safety',
    badge: 'SAFETY',
    title: 'Monkey Alert: Design Block, North Gate & Hostel Route',
    summary: 'Monkeys are frequently spotted around Design Block, North Gate, and the lanes leading to Boys’ Hostels. Keep snacks, polybags, and open bottles tucked inside your backpack.',
    x: -415,
    z: -278,
    dist: 340,
    locationLabel: 'Monkey Alert Zone (North Gate / Hostels)'
  },
  {
    id: 'food-mother-dairy',
    category: 'food',
    badge: 'FOOD',
    title: 'Better Maggi? Try Mother Dairy & Safal Over Canteen',
    summary: 'Insider pick: Maggi, shakes, and quick snacks at Mother Dairy & Safal (junction between Bhaskara BH and APJ Complex) beat the regular canteen rush — especially during lunch breaks.',
    x: -180.5,
    z: -149.0,
    dist: 310,
    locationLabel: 'Mother Dairy & Safal'
  },
  {
    id: 'library-timings',
    category: 'timings',
    badge: 'TIMINGS',
    title: 'Central Library Hours & Off Days',
    summary: `${CAMPUS_TIMINGS.library.weekdays} · ${CAMPUS_TIMINGS.library.saturday}. ${CAMPUS_TIMINGS.library.offDays}. ${CAMPUS_TIMINGS.library.note}`,
    x: 96,
    z: 48,
    dist: 320,
    locationLabel: 'Central Library, SAC & Gym'
  },
  {
    id: 'gym-timings',
    category: 'timings',
    badge: 'TIMINGS',
    title: 'Campus Gym Timings & Off Days',
    summary: `${CAMPUS_TIMINGS.gym.morning} · ${CAMPUS_TIMINGS.gym.evening}. ${CAMPUS_TIMINGS.gym.offDays}. ${CAMPUS_TIMINGS.gym.note}`,
    x: 251,
    z: 323,
    dist: 320,
    locationLabel: 'Sports Complex Gym'
  },
  {
    id: 'haunted-lane',
    category: 'hidden',
    badge: 'EXPLORE',
    title: 'Haunted Lane (Witch’s Lane) — Go With a Group!',
    summary: 'The secluded tree-lined lane wrapping around the Sports Ground, Cricket Field, Track & Courts down toward Saraswati Hostel (GH) gets eerie and dark after sunset. Best explored with friends!',
    x: 292,
    z: 332,
    dist: 360,
    locationLabel: 'Haunted Lane (Sports → Saraswati GH)'
  },
  {
    id: 'food-nescafe',
    category: 'food',
    badge: 'FOOD',
    title: 'Nescafé & Nescii Lawns Hangout',
    summary: 'Grab iced coffee or patties at Nescafé right beside Moksha Ground, then chill on Nescii Lawn 1 or 2 flanking the Flag Roundabout — peak vibe in the late afternoon.',
    x: -148,
    z: 69,
    dist: 320,
    locationLabel: 'Nescafé & Nescii Lawns'
  },
  {
    id: 'hidden-bank',
    category: 'hidden',
    badge: 'TIP',
    title: 'SBI & Union Bank Are Inside Admin Block (Lower Ground)',
    summary: 'Freshers often hunt for a standalone bank building — both State Bank of India and Union Bank of India branches are right on the lower ground floor under the Admin Block south wing.',
    x: -109,
    z: 130,
    dist: 300,
    locationLabel: 'Admin · SBI & Union Bank'
  },
  {
    id: 'hidden-nursery',
    category: 'hidden',
    badge: 'HIDDEN',
    title: 'Flower Nursery & Hydroponics Polyhouses (Beside Saraswati GH)',
    summary: 'Tucked quietly next to Saraswati Hostel is NSUT’s sprawling Flower Nursery & Hydroponics complex — 6 arched white polyhouse tunnels, shade-net beds, and seasonal blooms.',
    x: 51.5,
    z: 397.5,
    dist: 310,
    locationLabel: 'Flower Nursery & Hydroponics Polyhouses'
  },
  {
    id: 'hidden-stationery',
    category: 'hidden',
    badge: 'TIP',
    title: 'Printouts, Records & Last-Minute Lab Files',
    summary: 'Head to the Stationery & Shopping Complex right behind APJ Complex & Smart Block for quick printouts, spiral binding, and lab manuals before morning viva.',
    x: -65,
    z: -169,
    dist: 310,
    locationLabel: 'Stationery & Shopping Complex'
  },
  {
    id: 'hidden-pond',
    category: 'hidden',
    badge: 'HIDDEN',
    title: 'Quiet North Pond Loop Walk',
    summary: 'Follow the connected northern road past Kaveri Hostel & Type II Quarters to reach the serene North Campus Pond — great for a quiet evening walk away from the academic rush.',
    x: -29,
    z: -482,
    dist: 360,
    locationLabel: 'North Campus Pond'
  }
];
