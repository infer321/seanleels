// What each sign is, in short plain words, with the pages each statement came from. No DOM here.
// `unsourced` lists what the drawing or the settings needed but no source gave.
const S = {
  msdAbrasion: { label: 'MSD Manual: corneal abrasions and foreign bodies', url: 'https://www.msdmanuals.com/professional/injuries-poisoning/eye-trauma/corneal-abrasions-and-corneal-foreign-bodies' },
  slitLamp: { label: 'EyeWiki: slit lamp examination', url: 'https://eyewiki.org/Slit_Lamp_Examination' },
  aaoLamp: { label: 'AAO: how to use the slit lamp', url: 'https://aao.org/young-ophthalmologists/yo-info/article/how-to-use-slit-lamp' },
  aafpRust: { label: 'American Family Physician 2017: rust ring', url: 'https://www.aafp.org/pubs/afp/issues/2017/0315/p389.html' },
  iowaMetal: { label: 'Iowa EyeRounds: metallic foreign body', url: 'https://eyerounds.org/atlas/pages/metallic-FB-cornea/index.htm' },
  bacterial: { label: 'EyeWiki: bacterial keratitis', url: 'https://eyewiki.org/Bacterial_Keratitis' },
  msdUlcer: { label: 'MSD Manual: corneal ulcer', url: 'https://www.msdmanuals.com/professional/eye-disorders/corneal-disorders/corneal-ulcer' },
  uveitisReview: { label: 'Review of uveitis signs, PMC6095364', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6095364' },
  yaleHypopyon: { label: 'Yale Emergency Medicine: hypopyon', url: 'https://medicine.yale.edu/emergencymed/education/resources/slit-lamp/eye-pain/hypopyon/' },
  hsv: { label: 'EyeWiki: herpes simplex epithelial keratitis', url: 'https://eyewiki.org/Herpes_Simplex_Epithelial_Keratitis' },
  merckHsv: { label: 'Merck Manual: herpes simplex keratitis', url: 'https://www.merckmanuals.com/professional/eye-disorders/corneal-disorders/herpes-simplex-keratitis' },
  sun: { label: 'SUN Working Group 2005, abstract (Am J Ophthalmol)', url: 'https://doi.org/10.1016/j.ajo.2005.03.057' },
  root: { label: 'Root: cell and flare in the eye', url: 'https://timroot.com/cell-and-flare-in-the-eye-video/' },
  arlt: { label: "EyeWiki: Arlt's triangle", url: "https://eyewiki.org/Arlt's_Triangle" },
  roKp: { label: 'Review of Optometry: keratic precipitates', url: 'https://reviewofoptometry.com/article/ro0717-lymphocytes-on-the-loose' },
  iowaKp: { label: 'Iowa EyeRounds: mutton-fat precipitates', url: 'https://eyerounds.org/atlas/pages/KP-Mutton-Fat-keratic-PPT/index.htm' },
  hyphema: { label: 'EyeWiki: hyphema', url: 'https://eyewiki.aao.org/Hyphema' },
  cataract: { label: 'EyeWiki: cataract', url: 'https://eyewiki.org/Cataract' },
  iowaCataract: { label: 'Iowa EyeRounds: cataract for medical students', url: 'https://webeye.ophth.uiowa.edu/eyeforum/tutorials/cataract-for-Med-Students/Page2.htm' },
  moranCataract: { label: 'Moran CORE: cataract photographs', url: 'https://morancore.utah.edu/?p=24940' },
  aaoCortical: { label: 'AAO: cortical cataract photograph', url: 'https://aao.org/image/cortical-cataracts' },
  vanHerick: { label: 'Iowa EyeRounds: van Herick grades', url: 'https://webeye.ophth.uiowa.edu/gonioscopy/cases/van-herick/van-herick-angle-depth-estimation.htm' },
  moranAngle: { label: 'Moran CORE: angle assessment', url: 'https://morancore.utah.edu/wp-content/uploads/2025/11/AngleAssessment.pdf' },
  pterygium: { label: 'EyeWiki: pterygium', url: 'https://eyewiki.org/Pterygium' },
};

const list = [
  {
    id: 'abrasion', name: 'Corneal abrasion', site: 'cornea',
    description: 'Part of the surface layer of the cornea is missing. In white light it is easy to miss. With fluorescein and blue light the bare patch glows green.',
    sources: [S.msdAbrasion, S.slitLamp],
    unsourced: ['The size and outline drawn here.', 'How faint the edge looks in white light.'],
  },
  {
    id: 'foreignBody', name: 'Metal foreign body with a rust ring', site: 'cornea',
    description: 'A small dark speck sits in the cornea. Iron can leave a brown-orange ring around it within hours. A thin slit shows how deep the speck goes.',
    sources: [S.msdAbrasion, S.aafpRust, S.iowaMetal],
    unsourced: ['The size of the speck and the ring.', 'The faint gray haze around the ring.'],
  },
  {
    id: 'ulcer', name: 'Corneal ulcer', site: 'cornea',
    description: 'A gray-white patch lies in the cornea, with the surface missing over it. The patch is the infiltrate. The missing surface takes up fluorescein.',
    sources: [S.bacterial, S.msdUlcer],
    unsourced: ['The size, and how far the haze spreads.'],
  },
  {
    id: 'dendrite', name: 'Herpes simplex dendrite', site: 'cornea',
    description: 'A thin line on the surface branches like a tree. Each branch ends in a small bulb. The bed of the line stains green with fluorescein.',
    sources: [S.hsv, S.merckHsv],
    unsourced: ['The length and width of the branches.', 'How it looks in white light without dye.'],
  },
  {
    id: 'kp', name: 'Keratic precipitates', site: 'cornea',
    description: 'Clumps of inflammatory cells stick to the back of the cornea. They gather in a wedge on the lower part, with its wide side down. Small ones look round and white. Large, greasy, yellowish ones are called mutton-fat.',
    sources: [S.roKp, S.arlt, S.iowaKp, S.slitLamp],
    unsourced: ['The number and size drawn here.', 'EyeWiki calls the wedge an inverted triangle. Review of Optometry says the base is down, and that is what is drawn.'],
  },
  {
    id: 'cells', name: 'Cells in the anterior chamber', site: 'anterior chamber',
    description: 'White blood cells float in the aqueous. They look like bright specks in the beam. They drift up near the warm iris and down near the cooler cornea.',
    sources: [S.uveitisReview, S.sun, S.slitLamp, S.aaoLamp, S.root],
    unsourced: ['The drift speed.', 'The exact count for each grade. It is the middle of the published range.'],
  },
  {
    id: 'flare', name: 'Flare in the anterior chamber', site: 'anterior chamber',
    description: 'Protein has leaked into the aqueous. The beam shows as a hazy path between the cornea and the lens, where it should be dark. The black pupil makes it easier to see. Flare can stay after the inflammation has calmed.',
    sources: [S.uveitisReview, S.sun, S.slitLamp, S.aaoLamp, S.root],
    unsourced: ['How bright the haze is at each grade.'],
  },
  {
    id: 'hypopyon', name: 'Hypopyon', site: 'anterior chamber',
    description: 'White blood cells have settled in a layer at the bottom of the anterior chamber. A small layer is easy to miss without the slit lamp.',
    sources: [S.uveitisReview, S.yaleHypopyon, S.msdUlcer],
    unsourced: ['The height drawn here.', 'The exact cream color.'],
  },
  {
    id: 'hyphema', name: 'Hyphema', site: 'anterior chamber',
    description: 'Blood has settled in the anterior chamber. It ranges from red to black, and clotted blood is darker. Measure its height from the lower limbus. Grade 1 fills less than a third of the chamber.',
    sources: [S.hyphema],
    unsourced: ['The exact height inside each grade.'],
  },
  {
    id: 'narrowAngle', name: 'Narrow angle', site: 'anterior chamber',
    description: 'The iris sits close to the cornea at its edge. With a thin beam at 60° on the limbus, compare the dark gap with the thickness of the cornea. A gap of a quarter or less is narrow. Only gonioscopy shows the angle itself.',
    sources: [S.vanHerick, S.moranAngle, S.aaoLamp, S.slitLamp],
    unsourced: ['The chamber depth in mm used for this eye.'],
  },
  {
    id: 'nuclear', name: 'Nuclear cataract', site: 'lens',
    description: 'The center of the lens turns yellow, then brown. A slanted slit shows the center apart from the clearer layer around it.',
    sources: [S.cataract, S.moranCataract, S.iowaCataract],
    unsourced: ['The shades for each grade.', 'The size of the center of the lens in this model.'],
  },
  {
    id: 'cortical', name: 'Cortical cataract', site: 'lens',
    description: 'Wedges like wheel spokes run between the edge and the center of the lens. They are often low and toward the nose. With light bounced back from the retina they show dark against the glow.',
    sources: [S.cataract, S.iowaCataract, S.aaoCortical],
    unsourced: ['The number and width of the spokes.', 'The white color in direct light.', 'The angle at which the glow appears.'],
  },
  {
    id: 'psc', name: 'Posterior subcapsular cataract', site: 'lens',
    description: 'A grainy patch lies near the center, just inside the back of the lens. It shows well against light bounced back from the retina.',
    sources: [S.cataract, S.moranCataract, S.iowaCataract],
    unsourced: ['The size drawn here.', 'The angle at which the glow appears.', 'Real eyes need the focus pushed further back than the front of the lens. This model does not ask for that.'],
  },
  {
    id: 'pterygium', name: 'Pterygium', site: 'conjunctiva',
    description: 'A wing of pink-white tissue grows from the conjunctiva onto the cornea. It is more often on the nasal side. Its vessels run straight toward the tip. A brown iron line at the edge means it has been there a long time.',
    sources: [S.pterygium],
    unsourced: ['How far it reaches onto the cornea here.', 'The gray tip.'],
  },
  {
    id: 'injection', name: 'Ciliary flush', site: 'conjunctiva',
    description: 'The white of the eye is red-violet, most of all right around the limbus. These are deeper vessels next to the inflamed ciliary body. It suggests iritis.',
    sources: [S.slitLamp, S.uveitisReview],
    unsourced: ['The width of the red band.', 'The spread-out pattern used for general redness.'],
  },
];

export const FINDINGS = Object.fromEntries(list.map((f) => [f.id, f]));
