// Built-in knowledge: the standard name-change checklist (UK and US), and a
// directory of organisations used to recognise accounts found in email or
// bank data. Priority drives ordering: critical -> high -> medium -> low.

export const PRIORITIES = ['critical', 'high', 'medium', 'low'];
export const PRIORITY_LABEL = {
  critical: 'Do first',
  high: 'Important',
  medium: 'Soon',
  low: 'When you get a chance',
};

export const CATEGORIES = {
  foundation: 'Foundations',
  identity: 'ID & travel',
  government: 'Government & tax',
  health: 'Health',
  bank: 'Banking & cards',
  savings: 'Savings, investments & pensions',
  credit: 'Loans, mortgage & credit',
  work: 'Work & professional',
  insurance: 'Insurance',
  home: 'Home & utilities',
  telecom: 'Phone & broadband',
  travel: 'Travel & loyalty',
  shopping: 'Shopping & subscriptions',
  digital: 'Email, social & digital',
  personal: 'Personal & legal',
  other: 'Other',
};

// How-to guidance per category, used for tasks created from discovery.
export const CATEGORY_HOWTO = {
  bank: 'Most banks let you change your name in the app or online by uploading a photo of your marriage certificate; otherwise visit a branch with the certificate and photo ID. Ask for new debit/credit cards in your new name.',
  savings: 'Log in and look for "personal details" or "change name". Pension and investment providers usually want a certified copy of your marriage certificate by post or upload. Update beneficiary/nomination forms at the same time.',
  credit: 'Contact the lender with your marriage certificate. For a mortgage, the lender updates its records; the property title can be updated separately (Land Registry form AP1 in England & Wales, or your county recorder in the US).',
  insurance: 'Call or update online. Policy documents must match your legal name, especially car insurance. Ask for updated documents and check named drivers/beneficiaries.',
  home: 'Update your account details online or by phone. Usually no documents are needed for utilities.',
  telecom: 'Update via your online account or by phone. Usually no documents needed.',
  travel: 'Update your profile and frequent-flyer account. Airlines need the name on bookings to match your passport. Some require a copy of the marriage certificate.',
  shopping: 'Update your name in account settings. Check saved delivery addresses and payment card names.',
  digital: 'Update your display name, email signature and profile. Consider whether you want a new email address.',
  work: 'Tell HR/payroll and send a copy of your marriage certificate. Update your email, ID badge and any professional register.',
  health: 'Update your details with your GP/doctor and dentist. Bring or send your marriage certificate if asked.',
  government: 'Follow the official process on the linked page.',
  personal: 'Update your records. Seek professional advice for legal documents such as wills.',
  identity: 'Follow the official process on the linked page.',
  foundation: '',
  other: 'Update your name via account settings, phone or email. Have your marriage certificate ready in case they ask.',
};

const UK = [
  {
    key: 'uk-cert', title: 'Get extra certified copies of your marriage certificate', org: 'Register office / GRO',
    category: 'foundation', priority: 'critical', url: 'https://www.gov.uk/order-copy-birth-death-marriage-certificate',
    how: 'Almost every organisation asks to see the certificate, and some keep posted copies for weeks. Order 2-3 extra certified copies from the register office where you married (or the GRO via GOV.UK) so you can run several changes at once. Photocopies are not accepted. In Scotland, order from NRS (ScotlandsPeople); in Northern Ireland from GRO NI.',
    docs: 'Marriage details (date, place)', cost: '£12.50 per copy (£38.50 priority) in England & Wales',
  },
  {
    key: 'uk-decide', title: 'Decide the exact new name and how you will use it', org: '',
    category: 'foundation', priority: 'critical',
    url: 'https://www.gov.uk/change-name-deed-poll',
    how: 'In the UK you do not need a deed poll to take your spouse\'s surname after marriage; the certificate is enough. In England & Wales you DO need a deed poll for a double-barrelled, blended or brand-new surname or a middle-name change (in Scotland the marriage certificate generally covers these). Write down the exact spelling and use it consistently everywhere.',
  },
  {
    key: 'uk-travel', title: 'Check upcoming travel bookings before changing your passport', org: '',
    category: 'foundation', priority: 'critical', url: 'https://www.gov.uk/changing-passport-information',
    how: 'Your ticket name must match your passport. If you have trips booked in your old name, either travel on the old passport first, or update the booking name with the airline before sending your passport off (you will be without it while it is processed).',
  },
  {
    key: 'uk-passport', title: 'Update your passport', org: 'HM Passport Office',
    category: 'identity', priority: 'critical', url: 'https://www.gov.uk/changing-passport-information', after: ['uk-cert', 'uk-travel'],
    how: 'Apply online for a new passport in your new name. You will send your current passport and your marriage certificate (documents are returned). Allow about 3 weeks, longer in busy periods. You cannot travel abroad while it is being processed, so plan around trips.',
    docs: 'Current passport, marriage certificate, digital photo', cost: '£102 online / £115.50 paper (adult, 2026)',
  },
  {
    key: 'uk-dvla', title: 'Update your driving licence', org: 'DVLA',
    category: 'identity', priority: 'critical', url: 'https://www.gov.uk/change-name-driving-licence', after: ['uk-cert'],
    how: 'A legal requirement: you can be fined up to £1,000 for not telling DVLA. A name change cannot be done online. Fill in form D1 (from most Post Offices) and post it to DVLA with your photocard licence and the ORIGINAL marriage certificate (no photocopies). It is free, and you can keep driving while you wait. Northern Ireland licences go to the DVA instead (nidirect).',
    docs: 'Form D1, current photocard licence, original marriage certificate', cost: 'Free (£17 extra only if you also change the photo)',
  },
  {
    key: 'uk-v5c', title: 'Update your vehicle log book (V5C)', org: 'DVLA',
    category: 'identity', priority: 'high', url: 'https://www.gov.uk/change-vehicle-details-registration-certificate', after: ['uk-cert'], optional: true,
    how: 'Only if you are the registered keeper of a vehicle. Fill in section 6 (or the "changes" section) of the V5C and post it to DVLA. Free.',
  },
  {
    key: 'uk-car-ins', title: 'Update your car insurance', org: '',
    category: 'insurance', priority: 'critical', optional: true,
    how: 'Your policy must show your correct legal name or it may be invalid when you claim. Call or update online; tell them about the driving licence change too.',
  },
  {
    key: 'uk-bank-main', title: 'Update your main bank account', org: '',
    category: 'bank', priority: 'critical', after: ['uk-cert'],
    how: 'Salary and bills flow through here, so do it early. Most banks accept the marriage certificate via app upload or in branch. Order new cards. Tip: use the Discover page to find all your other accounts automatically.',
  },
  {
    key: 'uk-employer', title: 'Tell your employer (HR & payroll)', org: '',
    category: 'work', priority: 'critical',
    how: 'Payroll name must match HMRC and your bank. Send HR a copy of your certificate; ask about your work email, ID badge, pension scheme and any security clearance.',
  },
  {
    key: 'uk-hmrc', title: 'Tell HMRC (tax and National Insurance)', org: 'HMRC',
    category: 'government', priority: 'high', url: 'https://www.gov.uk/tell-hmrc-change-of-details',
    how: 'Update online (Personal Tax Account → Your profile → Change name, Government Gateway login) or in the HMRC app. This also updates your National Insurance record and Self Assessment. Your employer reports your new name through payroll too, but doing it yourself avoids mismatches.',
  },
  {
    key: 'uk-electoral', title: 'Update the electoral register', org: 'Local council',
    category: 'government', priority: 'high', url: 'https://www.gov.uk/register-to-vote',
    how: 'Re-register with your new name. Being on the register at your address matters for your credit file.',
  },
  {
    key: 'uk-gp', title: 'Update your GP and the NHS', org: 'GP surgery',
    category: 'health', priority: 'high',
    url: 'https://www.nhs.uk/nhs-services/gps/how-to-register-with-a-gp-surgery/',
    how: 'The NHS App cannot change your name; ask your GP surgery (reception, or their online form). They usually need to see your marriage certificate and they update your NHS record, which feeds hospital letters and the NHS App. Tell any hospital clinic you are under too.',
  },
  {
    key: 'uk-ghic', title: 'Update your GHIC/EHIC health card', org: 'NHS Business Services Authority',
    category: 'travel', priority: 'medium', optional: true, url: 'https://www.nhs.uk/using-the-nhs/healthcare-abroad/apply-for-a-free-uk-global-health-insurance-card-ghic/', after: ['uk-passport'],
    how: 'If you have a UK GHIC or EHIC: NHSBSA updates the name when you send a copy of your marriage certificate with your reference number, name, date of birth and address. Only ever use the official NHS site; it is free.',
  },
  {
    key: 'uk-esta', title: 'Apply for a new US ESTA (if you travel to the USA)', org: 'U.S. Customs and Border Protection',
    category: 'travel', priority: 'medium', optional: true, url: 'https://esta.cbp.dhs.gov/', after: ['uk-passport'],
    how: 'An ESTA is tied to your passport. CBP says you need a new ESTA when you get a new passport or change your name, so apply again with the new passport details. Use only the official site; others charge extra.',
    cost: '$40 (official site)',
  },
  {
    key: 'uk-cards', title: 'Update credit cards and store cards', org: '',
    category: 'bank', priority: 'high', after: ['uk-cert'],
    how: 'Each card provider is separate from your bank (e.g. Amex, Barclaycard, MBNA, Capital One). Most need a short form plus a copy of the marriage certificate. Use Discover or "Add from common list" to add each one.',
  },
  {
    key: 'uk-breakdown', title: 'Update breakdown cover', org: 'AA / RAC / Green Flag',
    category: 'insurance', priority: 'low', optional: true,
    how: 'Update the member name online or by phone so it matches your driving licence.',
  },
  {
    key: 'uk-school', title: 'Tell your child\'s school or childcare provider', org: '',
    category: 'personal', priority: 'low', optional: true,
    how: 'Only if you have children: update your name as parent/guardian and emergency contact.',
  },
  {
    key: 'uk-dentist', title: 'Update your dentist and optician', org: '',
    category: 'health', priority: 'low',
    how: 'Tell them at your next appointment or by email.',
  },
  {
    key: 'uk-council', title: 'Update council tax', org: 'Local council',
    category: 'government', priority: 'medium', url: 'https://www.gov.uk/council-tax',
    how: 'Use your council\'s online form for a change of name on the council tax account. If you have just moved in together, also check you are both on the bill correctly.',
  },
  {
    key: 'uk-dwp', title: 'Tell DWP about benefits or State Pension', org: 'DWP',
    category: 'government', priority: 'medium', optional: true, url: 'https://www.gov.uk/report-benefits-change-circumstances',
    how: 'Only if you receive benefits, Child Benefit, or a State Pension. Report it as a change of circumstances for each benefit.',
  },
  {
    key: 'uk-slc', title: 'Update the Student Loans Company', org: 'Student Loans Company',
    category: 'government', priority: 'medium', optional: true, url: 'https://www.gov.uk/contact-student-loans-company/y/updating-your-details',
    how: 'Only if you have a student loan. Update your details in your online repayment account; if it cannot be done online you can upload form CO1 with evidence, or contact SLC.',
  },
  {
    key: 'uk-tv', title: 'Update your TV Licence', org: 'TV Licensing',
    category: 'home', priority: 'low', optional: true, url: 'https://www.tvlicensing.co.uk/help/updating-details',
    how: 'Update online: you need your licence number, the licence holder\'s surname and postcode. No new licence is issued; they just update the record.',
  },
  {
    key: 'uk-landlord', title: 'Update your mortgage lender or landlord', org: '',
    category: 'credit', priority: 'high',
    how: 'Tell your mortgage lender (with certificate) or your landlord/letting agent so the tenancy or mortgage records match.',
  },
  {
    key: 'uk-land-registry', title: 'Update the property title at HM Land Registry', org: 'HM Land Registry',
    category: 'credit', priority: 'low', optional: true, url: 'https://www.gov.uk/government/publications/change-the-register-ap1/guidance-change-your-name-after-marriage-or-civil-partnership',
    how: 'If you own property in England or Wales: post form AP1 (panels 1-7 and 15) with an official copy of the marriage certificate. Free. Worth doing before any remortgage, as lenders want the register to match. Scotland uses Registers of Scotland.',
  },
  {
    key: 'uk-pension', title: 'Update workplace and private pensions', org: '',
    category: 'savings', priority: 'high',
    how: 'Update the name with each pension provider and review your nomination of beneficiaries now you are married. Discover can find providers from your emails.',
  },
  {
    key: 'uk-nsi', title: 'Update NS&I / Premium Bonds', org: 'NS&I',
    category: 'savings', priority: 'medium', optional: true, url: 'https://www.nsandi.com/help/manage-your-details/change-personal-details',
    how: 'If you hold Premium Bonds or NS&I savings: change your details online, by the change of details form, or by letter. Have your holder\'s number ready; each holder fills in their own form. NS&I may ask for evidence of the name change.',
  },
  {
    key: 'uk-credit-ref', title: 'Check your credit file a month or two later', org: 'Experian / Equifax / TransUnion',
    category: 'credit', priority: 'low', after: ['uk-bank-main'],
    how: 'Credit files update as lenders report your new name. Check a free credit report after a couple of months to make sure old and new names are linked correctly.',
  },
  {
    key: 'uk-professional', title: 'Update professional registrations', org: '',
    category: 'work', priority: 'medium', optional: true,
    how: 'E.g. NMC, GMC, HCPC, SRA, ICAEW, teaching registration. Usually an online form plus the certificate.',
  },
  {
    key: 'uk-companies-house', title: 'Update Companies House (if you are a director)', org: 'Companies House',
    category: 'work', priority: 'medium', optional: true, url: 'https://www.gov.uk/file-changes-to-a-company-with-companies-house',
    how: 'Only if you are a company director or PSC. File a change of director\'s details online. Free.',
  },
  {
    key: 'uk-home-ins', title: 'Update home / contents insurance', org: '',
    category: 'insurance', priority: 'medium',
    how: 'Update the policyholder name; consider adding your spouse to a joint policy.',
  },
  {
    key: 'uk-life', title: 'Update life insurance and review beneficiaries', org: '',
    category: 'insurance', priority: 'medium', optional: true,
    how: 'Update your name and consider whether your spouse should be beneficiary or the policy written in trust.',
  },
  {
    key: 'uk-will', title: 'Make or update your will', org: '',
    category: 'personal', priority: 'medium',
    how: 'In England and Wales, marriage automatically revokes an existing will unless it was made "in contemplation of marriage". Make a new will in your new name, and tell your solicitor and executors about the change.',
  },
  {
    key: 'uk-utilities', title: 'Update energy, water and broadband', org: '',
    category: 'home', priority: 'medium',
    how: 'Usually just an online account change. Discover can find each provider for you from emails or bank direct debits.',
  },
  {
    key: 'uk-mobile', title: 'Update your mobile phone contract', org: '',
    category: 'telecom', priority: 'medium',
    how: 'Update the account holder name online or in-store.',
  },
  {
    key: 'uk-email', title: 'Update email display name, signature and social media', org: '',
    category: 'digital', priority: 'low',
    how: 'Change the display name on your email accounts, LinkedIn, Facebook, Instagram etc. Consider a new email address and forwarding from the old one.',
  },
  {
    key: 'uk-loyalty', title: 'Update loyalty cards, memberships and online shopping', org: '',
    category: 'shopping', priority: 'low',
    how: 'Nectar, Tesco Clubcard, Boots Advantage, Amazon, gym, National Trust, etc. Discover will surface most of these.',
  },
  {
    key: 'uk-vet', title: 'Update vet and pet microchip records', org: '',
    category: 'personal', priority: 'low', optional: true,
    how: 'The microchip database must show the keeper\'s correct name and contact details.',
  },
];

const US = [
  {
    key: 'us-cert', title: 'Get certified copies of your marriage certificate', org: 'County clerk / vital records',
    category: 'foundation', priority: 'critical',
    how: 'Order 2-3 certified copies from the county where you married. The SSA and passport agency need originals/certified copies and keep them for a while.',
    docs: 'Marriage details', cost: 'Varies by county (~$10-$30)',
  },
  {
    key: 'us-decide', title: 'Decide the exact new name', org: '',
    category: 'foundation', priority: 'critical',
    how: 'Confirm the spelling and whether you are keeping/moving your maiden name to a middle name. Some states allow this via the marriage license; others need a court order.',
  },
  {
    key: 'us-ssa', title: 'Update your Social Security card (do this first)', org: 'Social Security Administration',
    category: 'identity', priority: 'critical', url: 'https://www.ssa.gov/number-card', after: ['us-cert'],
    how: 'The SSA must be updated before the DMV, IRS and many banks will accept the change. Complete form SS-5 (some states allow starting online) and provide the certified marriage certificate and ID. Free.',
    docs: 'SS-5, certified marriage certificate, ID', cost: 'Free',
  },
  {
    key: 'us-dmv', title: 'Update your driver\'s license / REAL ID', org: 'State DMV',
    category: 'identity', priority: 'critical', after: ['us-ssa'],
    how: 'Most states require an in-person visit about 1-2 days after the SSA update has gone through. Bring the certified certificate and current license.',
  },
  {
    key: 'us-passport', title: 'Update your passport', org: 'U.S. Department of State',
    category: 'identity', priority: 'critical', url: 'https://travel.state.gov/namechange', after: ['us-cert'],
    how: 'Form DS-5504 (free, if passport issued less than a year ago), DS-82 (renewal by mail) or DS-11 (in person). Check booked travel first: tickets must match your passport.',
  },
  {
    key: 'us-employer', title: 'Tell your employer (HR, payroll, new W-4)', org: '',
    category: 'work', priority: 'critical', after: ['us-ssa'],
    how: 'Your payroll name must match SSA records or your W-2 will not match. HR may update your I-9 and benefits.',
  },
  {
    key: 'us-bank-main', title: 'Update your main bank account', org: '',
    category: 'bank', priority: 'critical', after: ['us-dmv'],
    how: 'Usually in branch with your new ID and certified certificate. Order new cards. Use Discover to find other accounts.',
  },
  { key: 'us-irs', title: 'Check IRS records match (file under new name)', org: 'IRS', category: 'government', priority: 'high', after: ['us-ssa'], url: 'https://www.irs.gov',
    how: 'The IRS gets your name from the SSA. File your next return in the new name only after SSA has updated, or your return may be rejected.' },
  { key: 'us-vote', title: 'Update voter registration', org: 'State election office', category: 'government', priority: 'high', url: 'https://vote.gov',
    how: 'Re-register online or by mail with your new name.' },
  { key: 'us-usps', title: 'Update USPS mail', org: 'USPS', category: 'home', priority: 'medium', url: 'https://www.usps.com',
    how: 'Make sure mail in your new name is delivered (especially if you also moved).' },
  { key: 'us-car-ins', title: 'Update car insurance and vehicle title/registration', org: '', category: 'insurance', priority: 'high', optional: true,
    how: 'Update the insurer, then the title/registration at the DMV.' },
  { key: 'us-health-ins', title: 'Update health insurance and doctors', org: '', category: 'health', priority: 'high',
    how: 'Update your insurer (often through work benefits) and each provider\'s office.' },
  { key: 'us-mortgage', title: 'Update mortgage lender or landlord', org: '', category: 'credit', priority: 'high',
    how: 'Tell your lender or landlord and provide the certificate.' },
  { key: 'us-retirement', title: 'Update 401(k)/IRA and review beneficiaries', org: '', category: 'savings', priority: 'high',
    how: 'Update the name and review beneficiary designations now you are married.' },
  { key: 'us-professional', title: 'Update professional licenses', org: '', category: 'work', priority: 'medium', optional: true,
    how: 'State licensing boards usually need a form and certificate.' },
  { key: 'us-will', title: 'Update will, trusts and powers of attorney', org: '', category: 'personal', priority: 'medium',
    how: 'Update documents to your new name and review beneficiaries.' },
  { key: 'us-utilities', title: 'Update utilities, phone and internet', org: '', category: 'home', priority: 'medium',
    how: 'Update online. Discover can find these from emails and bank transactions.' },
  { key: 'us-tsa', title: 'Update TSA PreCheck / Global Entry', org: 'TSA / CBP', category: 'travel', priority: 'medium', optional: true,
    how: 'Update your Known Traveler profile after your passport is updated.' },
  { key: 'us-email', title: 'Update email, social media and loyalty programs', org: '', category: 'digital', priority: 'low',
    how: 'Change display names and loyalty accounts.' },
];

// The checklist and directory below are the copy built into the app. A newer, signed copy
// downloaded from the central list (src/catalog-update.js) can replace them at runtime via
// useCatalog(), so TEMPLATES, DIRECTORY and the merchant matchers are `let` live bindings.
export let TEMPLATES = { UK, US };

// Directory of organisations: used to recognise accounts from email sender
// domains and bank transaction descriptions.
// [name, category, priority, domains, merchant keywords]
const D = [
  // UK banks & cards
  ['Barclays', 'bank', 'critical', ['barclays.co.uk', 'barclays.com', 'barclaycard.co.uk'], ['BARCLAYS', 'BARCLAYCARD']],
  ['HSBC', 'bank', 'critical', ['hsbc.co.uk', 'hsbc.com'], ['HSBC']],
  ['Lloyds Bank', 'bank', 'critical', ['lloydsbank.co.uk', 'lloydsbank.com'], ['LLOYDS']],
  ['NatWest', 'bank', 'critical', ['natwest.com'], ['NATWEST']],
  ['Royal Bank of Scotland', 'bank', 'critical', ['rbs.co.uk'], ['RBS']],
  ['Santander', 'bank', 'critical', ['santander.co.uk'], ['SANTANDER']],
  ['Nationwide', 'bank', 'critical', ['nationwide.co.uk'], ['NATIONWIDE']],
  ['Halifax', 'bank', 'critical', ['halifax.co.uk'], ['HALIFAX']],
  ['Bank of Scotland', 'bank', 'critical', ['bankofscotland.co.uk'], []],
  ['TSB', 'bank', 'critical', ['tsb.co.uk'], ['TSB']],
  ['Monzo', 'bank', 'critical', ['monzo.com'], ['MONZO']],
  ['Starling Bank', 'bank', 'critical', ['starlingbank.com'], ['STARLING']],
  ['Revolut', 'bank', 'high', ['revolut.com'], ['REVOLUT']],
  ['first direct', 'bank', 'critical', ['firstdirect.com'], ['FIRST DIRECT']],
  ['Metro Bank', 'bank', 'critical', ['metrobankonline.co.uk'], ['METRO BANK']],
  ['Virgin Money', 'bank', 'critical', ['virginmoney.com'], ['VIRGIN MONEY']],
  ['Co-operative Bank', 'bank', 'critical', ['co-operativebank.co.uk'], ['CO-OPERATIVE BANK']],
  ['Chase UK', 'bank', 'critical', ['chase.co.uk'], ['CHASE']],
  ['Kroo', 'bank', 'high', ['kroo.com'], ['KROO']],
  ['Zopa', 'bank', 'high', ['zopa.com'], ['ZOPA']],
  ['Tesco Bank', 'bank', 'high', ['tescobank.com'], ['TESCO BANK']],
  ['American Express', 'bank', 'high', ['americanexpress.com', 'aexp.com', 'welcome.aexp.com'], ['AMERICAN EXPRESS', 'AMEX']],
  ['Capital One', 'bank', 'high', ['capitalone.co.uk', 'capitalone.com'], ['CAPITAL ONE']],
  ['MBNA', 'bank', 'high', ['mbna.co.uk'], ['MBNA']],
  ['PayPal', 'bank', 'high', ['paypal.co.uk', 'paypal.com'], []],
  ['Wise', 'bank', 'medium', ['wise.com'], ['WISE']],
  ['Klarna', 'credit', 'medium', ['klarna.com'], ['KLARNA']],
  ['Clearpay', 'credit', 'medium', ['clearpay.co.uk'], ['CLEARPAY']],
  // UK savings / investing / pensions
  ['Chip', 'savings', 'medium', ['getchip.uk', 'chip.co.uk'], ['CHIP']],
  ['Plum', 'savings', 'medium', ['withplum.com'], ['PLUM']],
  ['Moneybox', 'savings', 'medium', ['moneyboxapp.com'], ['MONEYBOX']],
  ['Vanguard', 'savings', 'high', ['vanguardinvestor.co.uk', 'vanguard.co.uk', 'vanguard.com'], ['VANGUARD']],
  ['Hargreaves Lansdown', 'savings', 'high', ['hl.co.uk'], ['HARGREAVES']],
  ['AJ Bell', 'savings', 'high', ['ajbell.co.uk'], ['AJ BELL']],
  ['Trading 212', 'savings', 'medium', ['trading212.com'], ['TRADING 212']],
  ['Freetrade', 'savings', 'medium', ['freetrade.io'], ['FREETRADE']],
  ['Nutmeg', 'savings', 'medium', ['nutmeg.com'], ['NUTMEG']],
  ['NS&I', 'savings', 'medium', ['nsandi.com'], ['NS&I', 'NSANDI', 'PREMIUM BONDS']],
  ['Nest Pensions', 'savings', 'high', ['nestpensions.org.uk'], []],
  ['Zurich', 'insurance', 'medium', ['zurich.co.uk'], ['ZURICH']],
  ['Wesleyan', 'insurance', 'medium', ['wesleyan.co.uk'], ['WESLEYAN']],
  ['Ulster Bank', 'bank', 'critical', ['ulsterbank.co.uk'], ['ULSTER BANK']],
  ['The People\'s Pension', 'savings', 'high', ['thepeoplespension.co.uk'], []],
  ['Aviva', 'savings', 'high', ['aviva.co.uk', 'aviva.com'], ['AVIVA']],
  ['Scottish Widows', 'savings', 'high', ['scottishwidows.co.uk'], ['SCOTTISH WIDOWS']],
  ['Legal & General', 'savings', 'high', ['landg.com', 'legalandgeneral.com'], ['LEGAL & GENERAL', 'L&G']],
  ['Royal London', 'savings', 'high', ['royallondon.com'], ['ROYAL LONDON']],
  ['Standard Life', 'savings', 'high', ['standardlife.co.uk'], ['STANDARD LIFE']],
  ['PensionBee', 'savings', 'high', ['pensionbee.com'], ['PENSIONBEE']],
  // UK insurance
  ['Admiral', 'insurance', 'high', ['admiral.com'], ['ADMIRAL']],
  ['Direct Line', 'insurance', 'high', ['directline.com'], ['DIRECT LINE']],
  ['LV=', 'insurance', 'high', ['lv.com'], ['LV INSURANCE', 'LIVERPOOL VICTORIA']],
  ['AXA', 'insurance', 'high', ['axa.co.uk'], ['AXA']],
  ['Churchill', 'insurance', 'high', ['churchill.com'], ['CHURCHILL']],
  ['Hastings Direct', 'insurance', 'high', ['hastingsdirect.com'], ['HASTINGS']],
  ['Vitality', 'insurance', 'medium', ['vitality.co.uk'], ['VITALITY']],
  ['Bupa', 'insurance', 'medium', ['bupa.co.uk'], ['BUPA']],
  ['Petplan', 'insurance', 'low', ['petplan.co.uk'], ['PETPLAN']],
  // UK government
  ['DVLA', 'government', 'critical', ['dvla.gov.uk'], ['DVLA']],
  ['HMRC', 'government', 'high', ['hmrc.gov.uk'], ['HMRC']],
  ['Student Loans Company', 'government', 'medium', ['slc.co.uk'], ['SLC', 'STUDENT LOANS']],
  ['TV Licensing', 'home', 'low', ['tvlicensing.co.uk'], ['TV LICENCE', 'TV LICENSING']],
  ['Council tax', 'government', 'medium', [], ['COUNCIL TAX', 'BOROUGH COUNCIL', 'CITY COUNCIL', 'DISTRICT COUNCIL']],
  // UK utilities & telecoms
  ['Octopus Energy', 'home', 'medium', ['octopus.energy', 'octopusenergy.com'], ['OCTOPUS ENERGY', 'OCTOPUS']],
  ['British Gas', 'home', 'medium', ['britishgas.co.uk'], ['BRITISH GAS']],
  ['EDF', 'home', 'medium', ['edfenergy.com'], ['EDF ENERGY', 'EDF']],
  ['E.ON Next', 'home', 'medium', ['eonnext.com', 'eonenergy.com'], ['E.ON', 'EON NEXT']],
  ['OVO Energy', 'home', 'medium', ['ovoenergy.com'], ['OVO']],
  ['ScottishPower', 'home', 'medium', ['scottishpower.co.uk'], ['SCOTTISHPOWER', 'SCOTTISH POWER']],
  ['Thames Water', 'home', 'medium', ['thameswater.co.uk'], ['THAMES WATER']],
  ['Severn Trent', 'home', 'medium', ['stwater.co.uk'], ['SEVERN TRENT']],
  ['United Utilities', 'home', 'medium', ['unitedutilities.com'], ['UNITED UTILITIES']],
  ['Anglian Water', 'home', 'medium', ['anglianwater.co.uk'], ['ANGLIAN WATER']],
  ['Yorkshire Water', 'home', 'medium', ['yorkshirewater.com'], ['YORKSHIRE WATER']],
  ['BT', 'telecom', 'medium', ['bt.com'], ['BT GROUP', 'BRITISH TELECOM']],
  ['Sky', 'telecom', 'medium', ['sky.com', 'sky.uk'], ['SKY DIGITAL', 'SKY UK', 'SKY SUBSCRIPTION']],
  ['Virgin Media', 'telecom', 'medium', ['virginmedia.com', 'virginmedia.co.uk'], ['VIRGIN MEDIA']],
  ['TalkTalk', 'telecom', 'medium', ['talktalk.co.uk'], ['TALKTALK']],
  ['Plusnet', 'telecom', 'medium', ['plus.net', 'plusnet.com'], ['PLUSNET']],
  ['Hyperoptic', 'telecom', 'medium', ['hyperoptic.com'], ['HYPEROPTIC']],
  ['Community Fibre', 'telecom', 'medium', ['communityfibre.co.uk'], ['COMMUNITY FIBRE']],
  ['EE', 'telecom', 'medium', ['ee.co.uk'], ['EE LIMITED', 'EE MOBILE']],
  ['Vodafone', 'telecom', 'medium', ['vodafone.co.uk', 'vodafone.com'], ['VODAFONE']],
  ['O2', 'telecom', 'medium', ['o2.co.uk'], ['O2 UK', 'TELEFONICA']],
  ['Three', 'telecom', 'medium', ['three.co.uk'], ['THREE.CO.UK', 'HUTCHISON 3G']],
  ['giffgaff', 'telecom', 'medium', ['giffgaff.com'], ['GIFFGAFF']],
  ['iD Mobile', 'telecom', 'medium', ['idmobile.co.uk'], ['ID MOBILE']],
  ['Lebara', 'telecom', 'medium', ['lebara.co.uk'], ['LEBARA']],
  // Health
  ['NHS', 'health', 'high', ['nhs.uk', 'nhs.net'], []],
  // Travel & loyalty
  ['British Airways', 'travel', 'medium', ['ba.com', 'britishairways.com', 'email.ba.com'], ['BRITISH AIRWAYS', 'BRIT AIR']],
  ['easyJet', 'travel', 'medium', ['easyjet.com'], ['EASYJET']],
  ['Ryanair', 'travel', 'medium', ['ryanair.com'], ['RYANAIR']],
  ['Jet2', 'travel', 'medium', ['jet2.com', 'jet2holidays.com'], ['JET2']],
  ['Virgin Atlantic', 'travel', 'medium', ['virginatlantic.com', 'fly.virgin.com'], ['VIRGIN ATLANTIC']],
  ['TUI', 'travel', 'medium', ['tui.co.uk'], ['TUI']],
  ['Trainline', 'travel', 'low', ['trainline.com'], ['TRAINLINE']],
  ['Booking.com', 'travel', 'low', ['booking.com'], []],
  ['Airbnb', 'travel', 'low', ['airbnb.com', 'airbnb.co.uk'], ['AIRBNB']],
  ['Uber', 'travel', 'low', ['uber.com'], ['UBER']],
  ['Nectar', 'shopping', 'low', ['nectar.com'], []],
  ['Tesco Clubcard', 'shopping', 'low', ['tesco.com'], ['TESCO']],
  ['Sainsbury\'s', 'shopping', 'low', ['sainsburys.co.uk'], ['SAINSBURYS', 'SAINSBURY']],
  ['Boots', 'shopping', 'low', ['boots.com'], ['BOOTS']],
  ['Ocado', 'shopping', 'low', ['ocado.com'], ['OCADO']],
  ['John Lewis / Waitrose', 'shopping', 'low', ['johnlewis.co.uk', 'waitrose.com'], ['JOHN LEWIS', 'WAITROSE']],
  ['Marks & Spencer', 'shopping', 'low', ['marksandspencer.com', 'mands.com'], ['M&S', 'MARKS & SPENCER', 'MARKS&SPENCER']],
  ['ASOS', 'shopping', 'low', ['asos.com'], ['ASOS']],
  ['Next', 'shopping', 'low', ['next.co.uk'], ['NEXT RETAIL', 'NEXT DIRECTORY']],
  ['Deliveroo', 'shopping', 'low', ['deliveroo.co.uk'], ['DELIVEROO']],
  ['Just Eat', 'shopping', 'low', ['just-eat.co.uk'], ['JUST EAT']],
  ['eBay', 'shopping', 'low', ['ebay.co.uk', 'ebay.com'], ['EBAY']],
  ['Etsy', 'shopping', 'low', ['etsy.com'], ['ETSY']],
  ['Vinted', 'shopping', 'low', ['vinted.co.uk'], ['VINTED']],
  ['PureGym', 'shopping', 'low', ['puregym.com'], ['PUREGYM', 'PURE GYM']],
  ['The Gym Group', 'shopping', 'low', ['thegymgroup.com'], ['THE GYM GROUP', 'GYM GROUP']],
  ['David Lloyd', 'shopping', 'low', ['davidlloyd.co.uk'], ['DAVID LLOYD']],
  ['National Trust', 'shopping', 'low', ['nationaltrust.org.uk'], ['NATIONAL TRUST']],
  // Global digital
  ['Amazon', 'shopping', 'low', ['amazon.co.uk', 'amazon.com'], ['AMAZON', 'AMZN']],
  ['Apple', 'digital', 'low', ['apple.com', 'email.apple.com', 'id.apple.com'], ['APPLE.COM', 'APPLE COM BILL']],
  ['Google', 'digital', 'low', ['google.com', 'accounts.google.com'], ['GOOGLE']],
  ['Microsoft', 'digital', 'low', ['microsoft.com', 'accountprotection.microsoft.com'], ['MICROSOFT', 'MSFT']],
  ['Netflix', 'shopping', 'low', ['netflix.com'], ['NETFLIX']],
  ['Spotify', 'shopping', 'low', ['spotify.com'], ['SPOTIFY']],
  ['Disney+', 'shopping', 'low', ['disneyplus.com'], ['DISNEY PLUS', 'DISNEYPLUS']],
  ['LinkedIn', 'digital', 'low', ['linkedin.com'], ['LINKEDIN']],
  ['Facebook', 'digital', 'low', ['facebookmail.com', 'facebook.com'], []],
  ['Instagram', 'digital', 'low', ['instagram.com', 'mail.instagram.com'], []],
  ['Airline / Hotel loyalty (Hilton)', 'travel', 'low', ['hilton.com'], ['HILTON']],
  ['Marriott Bonvoy', 'travel', 'low', ['marriott.com'], ['MARRIOTT']],
  // US
  ['Chase', 'bank', 'critical', ['chase.com'], ['CHASE']],
  ['Bank of America', 'bank', 'critical', ['bankofamerica.com', 'ealerts.bankofamerica.com'], ['BANK OF AMERICA', 'BKOFAMERICA']],
  ['Wells Fargo', 'bank', 'critical', ['wellsfargo.com'], ['WELLS FARGO']],
  ['Citi', 'bank', 'critical', ['citi.com', 'citibank.com'], ['CITI']],
  ['U.S. Bank', 'bank', 'critical', ['usbank.com'], ['US BANK']],
  ['Ally', 'bank', 'critical', ['ally.com'], ['ALLY']],
  ['Discover', 'bank', 'high', ['discover.com'], ['DISCOVER']],
  ['Venmo', 'bank', 'medium', ['venmo.com'], ['VENMO']],
  ['Schwab', 'savings', 'high', ['schwab.com'], ['SCHWAB']],
  ['Fidelity', 'savings', 'high', ['fidelity.com'], ['FIDELITY']],
  ['GEICO', 'insurance', 'high', ['geico.com'], ['GEICO']],
  ['Progressive', 'insurance', 'high', ['progressive.com'], ['PROGRESSIVE']],
  ['State Farm', 'insurance', 'high', ['statefarm.com'], ['STATE FARM']],
  ['Allstate', 'insurance', 'high', ['allstate.com'], ['ALLSTATE']],
  ['Verizon', 'telecom', 'medium', ['verizon.com', 'verizonwireless.com'], ['VERIZON']],
  ['AT&T', 'telecom', 'medium', ['att.com', 'att-mail.com'], ['AT&T', 'ATT']],
  ['T-Mobile', 'telecom', 'medium', ['t-mobile.com'], ['T-MOBILE']],
  ['Xfinity', 'telecom', 'medium', ['xfinity.com', 'comcast.net'], ['COMCAST', 'XFINITY']],
  ['Spectrum', 'telecom', 'medium', ['spectrum.net', 'charter.com'], ['SPECTRUM']],
];

// Direct "change your name" pages and organisation-specific tips, researched
// December 2026. Links were checked live where the site allows automated checks;
// a few banks block them, so their links come from search-indexed help pages.
// Anything without a link still gets a "find their name-change page" search button.
const LINKS = {
  'Barclays': ['https://www.barclays.co.uk/help/your-details/change-name/', 'Visit a branch with your original marriage certificate, or post certified copies with their Change of Name form (covers personal current, savings and loan accounts).'],
  'HSBC': ['https://www.hsbc.co.uk/help/banking-made-easy/update-your-details/change-name/', 'Bring your marriage certificate plus a document in your previous name (passport, licence or birth certificate).'],
  'Lloyds Bank': ['https://www.lloydsbank.com/online-banking/profile-and-settings/change-your-name.html', 'Quickest in the Lloyds app (Your profile → Change name) using a driving licence or passport already in your new name. Otherwise print their form and take it to a branch with the certificate. One change updates all your Lloyds Banking Group accounts.'],
  'Halifax': ['https://www.halifax.co.uk/helpcentre/manage-your-details/change-your-name.html', 'In branch or by letter with your certificate; it updates all your Lloyds Banking Group accounts. Insurance bought through Halifax must be updated with the insurer separately.'],
  'Bank of Scotland': ['https://www.bankofscotland.co.uk/aboutonline/profile-and-settings/change-your-name.html', 'Can be done in the app with ID in your new name, or with your marriage certificate. Some insurance sold by the bank is run by other firms; update those separately.'],
  'NatWest': ['https://www.natwest.com/banking-with-natwest/how-to/change-my-details.html', 'By phone or in branch with your marriage certificate; their help page also lists an email route for documents. Usually updated in 2-4 working days.'],
  'Royal Bank of Scotland': ['https://www.rbs.co.uk/banking-with-royal-bank-of-scotland/how-to/change-my-details.html', 'Telephone banking or a branch, with your marriage certificate.'],
  'Ulster Bank': ['https://digital.ulsterbank.co.uk/support-centre/view-or-change-your-details/update-details/how-do-i-change-my-name-with-the-bank.html', 'By phone or branch; usually updated in 2-4 working days.'],
  'Santander': ['https://www.santander.co.uk/personal/support/customer-support/changing-your-details', 'See the "Changing your name" section of the page. Have your marriage certificate ready.'],
  'Nationwide': ['https://www.nationwide.co.uk/help/your-details/change-your-name-title-gender/', 'Visit a branch with your certificate, or post their change of name form with a certified copy to Nationwide, Swindon SN38 1NW.'],
  'Monzo': ['https://monzo.com/help/account-and-profile/update-legal-name', 'In-app chat: send a photo of your marriage certificate or ID in your new name.'],
  'Starling Bank': ['https://www.starlingbank.com/blog/how-to-update-your-personal-details-in-the-starling-app/', 'In-app chat with Customer Service; scan your marriage certificate. Often done within minutes.'],
  'Revolut': ['https://help.revolut.com/help/profile-and-plan/profile-plan/profile-settings/how-do-i-change-my-name/', 'Needs government ID in your new name, so do it after your passport or licence is updated.'],
  'American Express': ['https://www.americanexpress.com/content/dam/amex/en-gb/resources/disclosure-form/name-change-formv6.pdf', 'Complete the name change declaration form and attach a copy of your marriage certificate.'],
  'MBNA': ['https://www.mbna.co.uk/online-services/profile-and-settings/change-your-name.html', 'Send their form with evidence by post; original documents are returned.'],
  'Capital One': ['', 'Call the number on the back of your card to change your name.'],
  'PayPal': ['https://www.paypal.com/uk/cshelp/article/how-do-i-change-the-name-on-my-paypal-account-help564', 'Settings → Change name → choose a legal name change; you may need to upload documents. Your PayPal and bank account names need to match.'],
  'NS&I': ['https://www.nsandi.com/help/manage-your-details/change-personal-details', 'Change online, by form or by letter, quoting your holder\'s number.'],
  'Aviva': ['https://www.aviva.co.uk/help-and-support/retirement/retirement-change-of-name/', 'Online change of name form for pensions and policies; they ask for proof if they cannot verify electronically.'],
  'Royal London': ['https://www.royallondon.com/existing-customers/help-and-support/update-your-details/pension-plan/', 'They need documentary evidence (marriage certificate).'],
  'Nest Pensions': ['https://www.nestpensions.org.uk/schemeweb/memberhelpcentre/my-details-and-preferences/update-my-details.html', 'Update via your Nest account; they may ask for evidence. Your employer should also update payroll.'],
  'Legal & General': ['https://www.legalandgeneral.com/forms/workplace-forms/name-change/', 'Online name change form for workplace pensions.'],
  'The People\'s Pension': ['https://www.peoplespension.co.uk/help-and-support/faqs/member/if-i-change-my-name-what-evidence-will-you-need-to-see/', 'Their FAQ lists the evidence they accept.'],
  'LV=': ['https://www.lv.com/life-insurance/existing-customers/change-name', 'Online change of name for existing life and pension customers.'],
  'Zurich': ['https://www.zurich.co.uk/life-insurance/manage-life-insurance/change-of-name', 'Change of name process for Zurich life policies.'],
  'Wesleyan': ['https://www.wesleyan.co.uk/help/change-name', 'Change the name on your policy.'],
  'British Gas': ['https://www.britishgas.co.uk/help-and-support/bills-and-payments/telling-us-if-your-bill-has-the-wrong-name', ''],
  'EE': ['https://ee.co.uk/help/profile/manage/change-my-account-in-the-case-of-a-life-event', 'Email a scan or photo of your marriage certificate, or take it to an EE store. A passport or bill alone is not accepted for a marriage name change.'],
  'Vodafone': ['https://www.vodafone.co.uk/help/account/how-do-i-change-my-name-title-or-date-of-birth', 'Fill in their online name change form and upload proof; usually changed within 24 hours.'],
  'O2': ['https://www.o2.co.uk/help/account/manage-your-account/changing-personal-details-in-my-o2', 'In My O2: Edit your name, then upload your marriage certificate.'],
  'Virgin Media': ['https://www.virginmedia.com/help/change-your-details', 'Download the Change of Details form and email it with a copy of the certificate (address on the form). If you also have O2, change it with O2 separately.'],
  'Sky': ['', 'Sky handles name changes by phone (150 from a Sky SIM).'],
  'TV Licensing': ['https://www.tvlicensing.co.uk/help/updating-details', 'Update online with your licence number, surname and postcode.'],
  'HMRC': ['https://www.gov.uk/tell-hmrc-change-of-details', ''],
  'DVLA': ['https://www.gov.uk/change-name-driving-licence', 'Name changes are by post only: form D1 + licence + original certificate. Free.'],
  'Student Loans Company': ['https://www.gov.uk/contact-student-loans-company/y/updating-your-details', ''],
  'NHS': ['https://www.nhs.uk/nhs-services/gps/how-to-register-with-a-gp-surgery/', 'Your GP surgery updates your NHS record; the NHS App cannot change your name.'],
  'Google': ['https://myaccount.google.com/personal-info', 'Personal info → Name. Your legal name for payments is separate (Name → Legal name) and can take up to 5 working days.'],
  'Microsoft': ['https://support.microsoft.com/help/4027722', 'Sign in to your Microsoft account, then Your info → Edit name. It can take up to a day to show everywhere; your Xbox gamertag is separate.'],
};

function buildDirectory(rows, links) {
  return rows.map(([name, category, priority, domains, merchants]) => {
    const [url = '', tip = ''] = links[name] || [];
    return { name, category, priority, domains, merchants, url, tip };
  });
}
export let DIRECTORY = buildDirectory(D, LINKS);

/** The built-in list in the shape that is published centrally (see scripts/catalog-publish.mjs). */
export const BUNDLED_CATALOG = { templates: { UK, US }, directory: D, links: LINKS };

/** Switch to another copy of the list (already verified and validated). */
export function useCatalog({ templates, directory, links }) {
  TEMPLATES = templates;
  DIRECTORY = buildDirectory(directory, links);
  merchantMatchers = buildMatchers(DIRECTORY);
}

export function findByName(name) {
  const n = String(name || '').toLowerCase();
  return DIRECTORY.find((o) => o.name.toLowerCase() === n) || null;
}

/** A link that finds an organisation's name-change instructions when we have no direct page. */
export function searchLink(org) {
  return `https://duckduckgo.com/?q=${encodeURIComponent(`${org} change name after marriage`)}`;
}

// Two-label public suffixes we care about, so "mail.barclays.co.uk" -> "barclays.co.uk".
const SECOND_LEVEL = new Set(['co.uk', 'org.uk', 'gov.uk', 'ac.uk', 'nhs.uk', 'me.uk', 'ltd.uk', 'plc.uk', 'com.au', 'co.nz', 'co.za', 'com.br', 'co.in', 'co.jp']);

export function baseDomain(host) {
  const h = String(host || '').toLowerCase().replace(/\.$/, '');
  const parts = h.split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const last2 = parts.slice(-2).join('.');
  if (SECOND_LEVEL.has(last2)) return parts.slice(-3).join('.');
  return last2;
}

export function findByDomain(host) {
  const h = String(host || '').toLowerCase();
  const base = baseDomain(h);
  for (const org of DIRECTORY) {
    for (const d of org.domains) {
      if (h === d || h.endsWith('.' + d) || base === d) return org;
    }
  }
  return null;
}

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function buildMatchers(directory) {
  return directory.flatMap((org) =>
    org.merchants.map((m) => ({ org, re: new RegExp(`(^|[^A-Z0-9])${escapeRe(m)}([^A-Z0-9]|$)`) })),
  ).sort((a, b) => b.re.source.length - a.re.source.length); // prefer more specific keywords
}
let merchantMatchers = buildMatchers(DIRECTORY);

export function findByMerchant(description) {
  const d = String(description || '').toUpperCase();
  for (const { org, re } of merchantMatchers) if (re.test(d)) return org;
  return null;
}

// Free / personal email providers: never "an account to update" on their own.
export const PERSONAL_EMAIL_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'hotmail.co.uk', 'live.com', 'live.co.uk',
  'yahoo.com', 'yahoo.co.uk', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'btinternet.com',
  'protonmail.com', 'proton.me', 'msn.com', 'gmx.com', 'mail.com',
]);
