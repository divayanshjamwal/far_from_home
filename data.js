window.NEXA_DATA = {
  currentUser: null,

  students: [],

  circles: [
    {
      id: 'circle-design',
      name: 'Design & Streetwear Lab',
      category: 'Creative',
      emoji: '🎨',
      members: 418,
      activeNow: 24,
      location: 'Design Studio B',
      nextMeetup: 'Today · 5:30 PM',
      description: 'Portfolio critiques, Figma jams, iPad sketching, and campus merch drops.',
      tags: ['UI/UX', 'Illustration', 'Merch']
    },
    {
      id: 'circle-foodies',
      name: 'Campus Foodies & Group Splits',
      category: 'Food & Hangout',
      emoji: '🌯',
      members: 890,
      activeNow: 51,
      location: 'Main Canteen Plaza',
      nextMeetup: 'Tonight · 8:00 PM',
      description: 'Split TacoMaya & Cantify bulk orders, rate shawarma spots, and skip cafeteria queues.',
      tags: ['Shawarma', 'Late Bites', 'Splits']
    },
    {
      id: 'circle-exams',
      name: 'StudyBuddy Finals Circle',
      category: 'Academics',
      emoji: '📚',
      members: 1240,
      activeNow: 86,
      location: 'Central Library 3F',
      nextMeetup: 'Live Now · 25/5 Pomodoro',
      description: 'Virtual & in-person exam prep groups with shared notes, mock papers, and quick doubts.',
      tags: ['Exam Prep', 'Free Notes', 'Pomodoro']
    },
    {
      id: 'circle-builders',
      name: 'CS Builders & Hackathons',
      category: 'Tech',
      emoji: '⚡',
      members: 640,
      activeNow: 37,
      location: 'Innovation Hub',
      nextMeetup: 'Sat · 2:00 PM',
      description: 'Find hackathon teammates, ship weekend web apps, and prep technical interviews.',
      tags: ['Web Dev', 'AI', 'Hackathons']
    },
    {
      id: 'circle-housing',
      name: 'Student Housing & Roommates',
      category: 'Campus Life',
      emoji: '🏡',
      members: 512,
      activeNow: 19,
      location: 'Student Union',
      nextMeetup: 'Sun · 11:00 AM',
      description: 'Verified off-campus flats, hostel swaps, furniture hand-me-downs, and roommate matching.',
      tags: ['Accommodation', 'Roommates', 'Sublets']
    },
    {
      id: 'circle-music',
      name: 'Amphitheater Jam & Climbing',
      category: 'Lifestyle',
      emoji: '🎸',
      members: 375,
      activeNow: 29,
      location: 'South Quad Lawn',
      nextMeetup: 'Fri · 6:00 PM',
      description: 'Sunset acoustic jams, bouldering trips, and spontaneous secret-spot campus meetups.',
      tags: ['Music', 'Climbing', 'Meetups']
    }
  ],

  studyRooms: [
    {
      id: 'room-dsa',
      title: 'DSA & System Design Sprint',
      host: 'Aarav Mehta',
      subject: 'Computer Science',
      seatsUsed: 18,
      seatsMax: 25,
      mode: '50m Deep Focus',
      tags: ['Graphs', 'DP', 'Interview Prep']
    },
    {
      id: 'room-orgchem',
      title: 'Organic Chemistry & Flashcards',
      host: 'Sofia Alvarez',
      subject: 'Sciences',
      seatsUsed: 12,
      seatsMax: 20,
      mode: '25m Pomodoro',
      tags: ['Mechanisms', 'Past Papers', 'Live Q&A']
    },
    {
      id: 'room-figma',
      title: 'Portfolio & Typography Critique',
      host: 'Maya Lin',
      subject: 'Design',
      seatsUsed: 9,
      seatsMax: 15,
      mode: 'Lo-Fi Co-work',
      tags: ['Figma', 'Case Studies', 'Critique']
    },
    {
      id: 'room-calc',
      title: 'Calculus III & Linear Algebra',
      host: 'John Carter',
      subject: 'Mathematics',
      seatsUsed: 21,
      seatsMax: 30,
      mode: '25m Pomodoro',
      tags: ['Vector Calc', 'Cheat Sheet', 'Finals']
    }
  ],

  studyMaterials: [
    {
      id: 'mat-1',
      title: 'Complete DSA Pattern Cheat Sheet (2026)',
      course: 'CS-204 · 48 Pages PDF',
      downloads: '4.2K',
      tag: 'FREE GUIDE'
    },
    {
      id: 'mat-2',
      title: 'UI/UX Case Study & Wireframe Starter Kit',
      course: 'DES-112 · Templates + Rubric',
      downloads: '2.9K',
      tag: 'DESIGN KIT'
    },
    {
      id: 'mat-3',
      title: 'Organic Chemistry Reaction Map & Past Finals',
      course: 'BIO-301 · Solved Solutions',
      downloads: '3.6K',
      tag: 'SOLVED'
    }
  ],

  vendors: [
    { id: 'all', name: 'All Kitchens', subtitle: 'Campus-wide menu', eta: '15-30 min' },
    { id: 'uniconnect', name: 'UniConnect Grill', subtitle: 'Shawarma & Burgers', eta: '15 min' },
    { id: 'cantify', name: 'Cantify Express', subtitle: 'Samosa, Rice & Chai', eta: '10 min' },
    { id: 'tacomaya', name: 'TacoMaya Fresh', subtitle: 'Tacos & Bowls', eta: '20 min' },
    { id: 'groov', name: 'Groov Bakery & Mart', subtitle: 'Artisan Bread & Snacks', eta: '25 min' }
  ],

  foodItems: [
    {
      id: 'shawarma',
      name: 'Loaded Garlic Shawarma',
      vendor: 'uniconnect',
      vendorLabel: 'UniConnect Grill',
      category: 'Snacks & Burgers',
      price: 200,
      currency: '₹',
      eta: '12 min',
      badge: 'Best Seller',
      desc: 'Char-grilled spiced chicken wrap with pickled veggies & toum.',
      emoji: '🌯',
      accent: '#F2E852'
    },
    {
      id: 'burger',
      name: 'Chicken Cheese Burger',
      vendor: 'uniconnect',
      vendorLabel: 'UniConnect Grill',
      category: 'Snacks & Burgers',
      price: 150,
      currency: '₹',
      eta: '15 min',
      badge: 'Hot Pick',
      desc: 'Crispy fillet, double cheddar melt, house slaw on toasted brioche.',
      emoji: '🍔',
      accent: '#F97316'
    },
    {
      id: 'cookies',
      name: 'Midnight Choco Cookies Box',
      vendor: 'groov',
      vendorLabel: 'Groov Bakery & Mart',
      category: 'Bakery & Mart',
      price: 250,
      currency: '₹',
      eta: '10 min',
      badge: 'Study Fuel',
      desc: 'Box of 6 warm dark-chocolate chunk cookies for late study rooms.',
      emoji: '🍪',
      accent: '#EC4899'
    },
    {
      id: 'samosa-chai',
      name: 'Cantify Samosa & Masala Chai',
      vendor: 'cantify',
      vendorLabel: 'Cantify Express',
      category: 'Snacks & Burgers',
      price: 60,
      currency: '₹',
      eta: '6 min',
      badge: 'Skip Queue',
      desc: '2 flaky spiced potato samosas with steaming cardamom chai.',
      emoji: '🥟',
      accent: '#FACC15'
    },
    {
      id: 'veg-rice',
      name: 'Cantify Veg & Sambar Rice Bowl',
      vendor: 'cantify',
      vendorLabel: 'Cantify Express',
      category: 'Meals & Bowls',
      price: 95,
      currency: '₹',
      eta: '10 min',
      badge: 'Campus Value',
      desc: 'Hearty homestyle spiced rice bowl with crispy papad & pickle.',
      emoji: '🍛',
      accent: '#22C55E'
    },
    {
      id: 'fajita-shrimp',
      name: 'Fajita Crispy Taco Duo',
      vendor: 'tacomaya',
      vendorLabel: 'TacoMaya Fresh',
      category: 'Meals & Bowls',
      price: 240,
      currency: '₹',
      eta: '18 min',
      badge: 'Fresh Prep',
      desc: '2 charred corn tacos with smoky fajita peppers, salsa & lime crema.',
      emoji: '🌮',
      accent: '#14B8A6'
    },
    {
      id: 'roti-toast',
      name: 'Groov Artisan Milk Toast & Jam',
      vendor: 'groov',
      vendorLabel: 'Groov Bakery & Mart',
      category: 'Bakery & Mart',
      price: 110,
      currency: '₹',
      eta: '12 min',
      badge: 'Morning Hit',
      desc: 'Thick golden brioche slices with whipped butter & berry compote.',
      emoji: '🍞',
      accent: '#F2E852'
    },
    {
      id: 'matcha',
      name: 'Iced Oat Matcha Latte',
      vendor: 'tacomaya',
      vendorLabel: 'TacoMaya Fresh',
      category: 'Drinks',
      price: 165,
      currency: '₹',
      eta: '8 min',
      badge: 'Liz Favorite',
      desc: 'Ceremonial grade matcha whisked over oat milk and crystal ice.',
      emoji: '🍵',
      accent: '#4ADE80'
    }
  ],

  mapPins: [
    {
      id: 'pin-library',
      title: 'Central Library Study Hub',
      type: 'Study Room',
      badge: '8+',
      x: 50,
      y: 44,
      activePeople: 18,
      summary: 'Aarav & 17 students running a 50/10 DSA + Finals sprint on Floor 3.',
      actionLabel: 'Join Study Room',
      targetView: 'study'
    },
    {
      id: 'pin-union',
      title: 'Student Union Rooftop',
      type: 'Secret Spot',
      badge: '5+',
      x: 56,
      y: 71,
      activePeople: 9,
      summary: 'Elizabeth & Maya sketching streetwear concepts with iced matcha.',
      actionLabel: 'Open Circle Chat',
      targetView: 'circles'
    },
    {
      id: 'pin-canteen',
      title: 'Main Canteen & Cantify Counter',
      type: 'Food Pickup',
      badge: '12+',
      x: 24,
      y: 56,
      activePeople: 26,
      summary: 'Fast pre-order pickup shelf — zero line for UniConnect & Cantify.',
      actionLabel: 'Order Food Now',
      targetView: 'food'
    },
    {
      id: 'pin-quad',
      title: 'North Quad Lawn Meetup',
      type: 'Hangout',
      badge: '6+',
      x: 33,
      y: 28,
      activePeople: 14,
      summary: 'Sunset acoustic jam & frisbee session starting at 6:00 PM.',
      actionLabel: 'RSVP Meetup',
      targetView: 'circles'
    },
    {
      id: 'pin-climbing',
      title: 'Campus Bouldering Wall',
      type: 'Activity',
      badge: '4+',
      x: 76,
      y: 30,
      activePeople: 7,
      summary: 'John Carter & 6 others doing beginner-friendly climbing drills.',
      actionLabel: 'Befriend Host',
      targetView: 'befriend'
    }
  ],

  initialMessages: {}
};
