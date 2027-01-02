/** The portal's Privacy Policy. When its wording changes, change PRIVACY_VERSION in consents.ts as well. */
export const PRIVACY_CONTACT = "president@msapakistan.org";

export const PRIVACY_POLICY: Array<{ title: string; text?: string; points?: string[] }> = [
  { title: "Who we are", text: "This portal is run by the Medical Students' Association of Pakistan (MSA-Pakistan), seat: Islamabad, Pakistan. This policy covers the member portal and the membership form. Our public website has its own policy at msapakistan.org/privacy-policy." },
  { title: "What we collect", points: [
    "From your application: your name, email, phone number, date of birth, gender, CNIC number, city and address; your course, year, institute and roll number; why you want to join; other organisations you belong to; the name on the account that paid the fee.",
    "The files you upload: your photo, a copy of your CNIC, your fee receipt and, for Local Council recruitment, your CV, motivation letter and plan of action.",
    "If you are under 18: the name and contact of your parent or guardian.",
    "While you are a member: your membership ID, positions, activities, certificates, letters, applications and votes cast where a vote is not secret, and what you write in the portal.",
    "For security: when you sign in, important changes to records and technical errors, with the internet address they came from where we need it.",
  ] },
  { title: "Why we use it", points: [
    "To check your identity, that you are a student, and your payment, and to decide on your application.",
    "To prepare your membership ID, card, letters and certificates, and to let others check that they are genuine.",
    "To run activities, elections, assemblies and exchanges that you take part in.",
    "To contact you about your application and membership.",
    "To send you the newsletter, which you agree to when you join and can stop later.",
  ] },
  { title: "Who can see it", points: [
    "National officials who handle membership see your application and documents.",
    "Officials of your Local Council see your membership details.",
    "Other members can find your name, photo, institute, council and email in the member directory. You can hide your email or your whole entry in Settings.",
    "Anyone who scans the code on your card, letter or certificate sees only what is needed to confirm that it is genuine.",
    "We do not sell your information. We give it to others outside MSA-Pakistan only when you apply for something with them, such as an exchange or a partner's program, or when the law requires it.",
  ] },
  { title: "Companies that help us", text: "Our hosting, file storage and email companies keep or carry the portal's data for us, and some of their computers may be outside Pakistan. Fonts load from Google. For the newsletter, your name and email address go to Kit, the service that sends it. Every newsletter has a link to unsubscribe." },
  { title: "Photos and videos", text: "When you join, you agree that we may use photos and videos of you from our activities in our publications. You can withdraw this in Settings at any time, and ask us to remove a picture that is already published." },
  { title: "If you are under 18", text: "You can apply only with the agreement of a parent or guardian, whose name and contact you give in the form. They can ask us about your information, and ask us to correct or delete it." },
  { title: "How long we keep it", text: "We keep your membership record while you are a member, and afterwards so that we can confirm your membership, positions and certificates. If your application is not accepted, or you no longer want to be a member, you can ask us to delete your information. We may need to keep some of it where the bylaws or the law require a record, such as payments and decisions." },
  { title: "How we protect it", text: "The portal uses an encrypted connection. Passwords are stored only in a scrambled form that nobody can read. Officials see only the parts of the portal they were given, and important changes are recorded. No system is perfectly safe: if something happens that puts your information at risk, we will tell you." },
  { title: "On your device", text: "The portal uses one cookie to keep you signed in, and no advertising cookies. While you fill in the membership form, your answers are saved in your own browser so that you can continue later. They are removed when you submit the form or press Start over." },
  { title: "Your choices", points: [
    "Ask what information we hold about you, and get a copy of it.",
    "Ask us to correct or delete it.",
    "Stop the newsletter or the use of your photos at any time in Settings, under Privacy.",
    "Withdraw your agreement to this policy. We can then no longer keep you as a member, because membership needs this information.",
  ] },
  { title: "Questions and changes", text: `Write to ${PRIVACY_CONTACT}. If this policy changes, we update this page and its date, and members are asked to agree to the new version.` },
];
