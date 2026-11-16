/**
 * School profile — single source for branding and contact details.
 * Aasiom is a general-purpose school ERP: the values below are neutral demo
 * placeholders. Replace them with the real school's details when deploying.
 */
export const SCHOOL = {
  name: "Aasiom",
  short: "Aasiom",
  product: "Aasiom School OS",
  society: "Aasiom Education Society",
  tagline: "Learn. Grow. Achieve — Together.",
  city: "Your City",
  address: "School Campus, Main Road, Your City, Your State 000000",
  landmark: "Main Road, Your City",
  phone: "+91 98765 43210",
  phoneRaw: "919876543210",
  email: "office@aasiom.in",
  website: "https://www.aasiom.in",
  hours: [
    { day: "Monday – Friday", time: "08:30 AM – 03:00 PM" },
    { day: "Saturday", time: "08:30 AM – 03:00 PM" },
    { day: "Sunday", time: "Weekly off" },
  ],
  mapUrl: "https://www.google.com/maps",
  social: {
    instagram: "https://www.instagram.com/",
    instagramHandle: "@aasiom",
    youtube: "https://www.youtube.com/",
    youtubeHandle: "@aasiom",
    whatsapp: "https://wa.me/919876543210",
  },
  chairman: {
    name: "Mr. Arvind Mehta",
    title: "Chairman",
    message:
      "It gives me great pride to see our school grow from a vision for quality education into a centre of academic excellence and character building. We aim to nurture values, discipline, resilience, leadership, life skills and a global outlook in every child. With modern infrastructure, innovative teaching and student-centred learning, we remain committed to giving our students the very best. I thank our dedicated teachers and staff, and warmly welcome every family to the new academic year.",
  },
  principal: {
    name: "Mrs. Meera Kulkarni",
    title: "Principal · M.Sc., B.Ed.",
    heading: "Empowering young minds to reach their fullest potential",
    message:
      "It is a great honour to serve as the Principal of our school. Our goal is a safe, inclusive and engaging environment where every child grows academically and personally. We focus on creativity, critical thinking and lifelong learning, so that our students become responsible global citizens. I encourage every student to take part in sports, clubs and activities, and I invite parents to partner with us in their child's education.",
  },
} as const;
