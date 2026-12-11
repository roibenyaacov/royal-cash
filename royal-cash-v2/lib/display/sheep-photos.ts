/**
 * The sheep a player gets until they upload their own photo.
 *
 * Real photographs, cropped to the face so they still read as a sheep at the
 * 36px seat size on the table. All are from Wikimedia Commons under licences
 * that allow use in an app with attribution; the credits are listed on the
 * terms page (lib/legal/content.ts reads them from here).
 */
export type SheepPhoto = {
  src: string
  author: string
  license: string
  source: string
}

export const SHEEP_PHOTOS: SheepPhoto[] = [
  {
    src: '/sheep/sheep-01.jpg',
    author: "Jan Schoepe",
    license: "CC BY-SA 3.0",
    source: "https://commons.wikimedia.org/wiki/File:Portrait_Of_A_Sheep_(246530019).jpeg",
  },
  {
    src: '/sheep/sheep-02.jpg',
    author: "Francesco Canu",
    license: "CC BY-SA 4.0",
    source: "https://commons.wikimedia.org/wiki/File:Sardinian_Sheep_portrait.jpg",
  },
  {
    src: '/sheep/sheep-03.jpg',
    author: "Kitty Terwolbeck from The Netherlands",
    license: "CC BY 2.0",
    source: "https://commons.wikimedia.org/wiki/File:Sheep_portrait_(14151953964).jpg",
  },
  {
    src: '/sheep/sheep-04.jpg',
    author: "stanze from Eure, France, Normandie",
    license: "CC BY-SA 2.0",
    source: "https://commons.wikimedia.org/wiki/File:Sheep_portrait_-_Flickr_-_stanzebla.jpg",
  },
  {
    src: '/sheep/sheep-05.jpg',
    author: "kitmasterbloke",
    license: "CC BY 2.0",
    source: "https://commons.wikimedia.org/wiki/File:Badger_faced_Welsh_Mountain_sheep.jpg",
  },
  {
    src: '/sheep/sheep-06.jpg',
    author: "Andrei Niemimäki from Turku, Finland",
    license: "CC BY-SA 2.0",
    source: "https://commons.wikimedia.org/wiki/File:Finnsheep_ram_close-up.jpg",
  },
  {
    src: '/sheep/sheep-07.jpg',
    author: "stephen jones from uk",
    license: "CC BY 2.0",
    source: "https://commons.wikimedia.org/wiki/File:Horned_Soay_ram_close-up.jpg",
  },
  {
    src: '/sheep/sheep-08.jpg',
    author: "Donald Macleod from Stornoway, Scotland",
    license: "CC BY 2.0",
    source: "https://commons.wikimedia.org/wiki/File:Blackface_ram_portrait.jpg",
  },
  {
    src: '/sheep/sheep-09.jpg',
    author: "MichaelMaggs",
    license: "CC BY-SA 3.0",
    source: "https://commons.wikimedia.org/wiki/File:Lundy_lamb_(head_detail).JPG",
  },
  {
    src: '/sheep/sheep-10.jpg',
    author: "MichaelMaggs",
    license: "CC BY-SA 3.0",
    source: "https://commons.wikimedia.org/wiki/File:Lundy_sheep_(head_detail).JPG",
  },
  {
    src: '/sheep/sheep-11.jpg',
    author: "Mark Dumont",
    license: "CC BY 2.0",
    source: "https://commons.wikimedia.org/wiki/File:Jacob_Sheep_at_the_Cinci_Zoo.jpg",
  },
]

export function sheepCreditLines(): string[] {
  return SHEEP_PHOTOS.map(
    (p) => `${p.author} — ${p.license} — ${p.source}`,
  )
}
