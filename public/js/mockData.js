
export const events = [
  {
    id: "event-1",
    title: "Incubator Hub Demo Night",
    description: "An evening showcasing innovative projects and ideas from emerging developers.",
    city: "Lagos",
    venue: "UNILAG Innovation Hub",
    date: "2027-01-20T17:00:00",
    published: true,
    tiers: [
      { id: "tier-1", name: "Regular", price: 250000, capacity: 100, sold: 35 },
      { id: "tier-2", name: "VIP", price: 500000, capacity: 30, sold: 30 }
    ]
  },
  {
    id: "event-2",
    title: "Tech and Innovation Conference",
    description: "Explore technology, software engineering and entrepreneurship.",
    city: "Abuja",
    venue: "Innovation Centre",
    date: "2027-02-15T10:00:00",
    published: true,
    tiers: [
      { id: "tier-3", name: "Standard", price: 150000, capacity: 80, sold: 20 },
      { id: "tier-4", name: "Premium", price: 400000, capacity: 20, sold: 5 }
    ]
  },
  {
    id: "event-3",
    title: "Creative Minds Meetup",
    description: "A networking event for creatives, designers and builders.",
    city: "Ibadan",
    venue: "Cocoa House",
    date: "2027-03-10T12:00:00",
    published: true,
    tiers: [
      { id: "tier-5", name: "General Admission", price: 100000, capacity: 50, sold: 0 }
    ]
  }
];

export const bookings = [];
