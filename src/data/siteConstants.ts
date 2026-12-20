import type { SiteSettings } from '../types';

export const SITE_CONTACT = {
  email: 'helpinghandsfoundation687@gmail.com',
  phone: '03110598205',
  contactPerson: 'Bahtair Gull',
  whatsapp: 'https://wa.me/923110598205',
  socials: {
    instagram: 'https://www.instagram.com/helpinghandfoundation.pk/',
    tiktok: 'https://www.tiktok.com/@helpinghandsofficiall',
    facebook: 'https://www.facebook.com/share/1EPx5dTu2v/',
    linkedin: 'https://pk.linkedin.com/in/helping-hands-foundation-7053a0454',
  },
  offices: [
    {
      city: 'Islamabad',
      address: 'Bahria Town Phase 7',
      note: 'Head office & education hub',
    },
    {
      city: 'Peshawar',
      address: 'Hayatabad',
      note: 'Regional skills & relief centre',
    },
  ],
};

export const NAV_LINKS = [
  { href: '#about', label: 'About' },
  { href: '#work', label: 'Our Work' },
  { href: '#projects', label: 'Projects' },
  { href: '#team', label: 'Team' },
  { href: '#sponsors', label: 'Partners' },
  { href: '#contact', label: 'Contact' },
];

export const HERO_STATS: Array<{
  key: keyof Pick<
    SiteSettings,
    'stat_lives' | 'stat_programmes' | 'stat_volunteers' | 'stat_delivered'
  >;
  value: string;
  label: string;
}> = [
  { key: 'stat_lives', value: '1000+', label: 'Lives impacted' },
  { key: 'stat_programmes', value: '5', label: 'Active programmes' },
  { key: 'stat_volunteers', value: '70+', label: 'Active volunteers' },
  { key: 'stat_delivered', value: '3+', label: 'Programmes delivered' },
];

export const CONTACT_SUBJECTS = [
  'General enquiry',
  'Donations & sponsorship',
  'Volunteer programme',
  'Partnerships & CSR',
  'Media & reporting',
];

export const VOLUNTEER_ROLES = [
  'Community Outreach Volunteer',
  'Teaching & Mentoring Support',
  'Food Kitchen Volunteer',
  'Medical & Relief Camp Assistant',
  'Media & Communications Support',
  'Logistics & Coordination',
];
