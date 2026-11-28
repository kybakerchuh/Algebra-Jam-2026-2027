export interface PlayerBio {
  name: string;
  num: number;
  role: string;
  speed: number;
  three: number;
  dunk: number;
  def: number;
  skin: string;
  dunkStyle: string;
  heightScale?: number;
}

export interface TeamDef {
  id: string;
  city: string;
  name: string;
  primary: string;
  secondary: string;
  players: [PlayerBio, PlayerBio];
}

export const NBA_TEAMS: TeamDef[] = [
  {
    id: 'ATL', city: 'Atlanta', name: 'Hawks', primary: '#E03A3E', secondary: '#C1D32F',
    players: [
      { name: 'Jalen Johnson', num: 1, role: 'Athletic Point-Forward', speed: 88, three: 78, dunk: 93, def: 84, skin: '#a56b38', dunkStyle: 'windmill' },
      { name: 'Nickeil Alexander-Walker', num: 7, role: 'Two-Way Combo Guard', speed: 87, three: 84, dunk: 78, def: 85, skin: '#8d5524', dunkStyle: 'one_hander' },
    ],
  },
  {
    id: 'BOS', city: 'Boston', name: 'Celtics', primary: '#007A33', secondary: '#BA9653',
    players: [
      { name: 'Jayson Tatum', num: 0, role: 'Two-Way Superstar Wing', speed: 87, three: 89, dunk: 89, def: 88, skin: '#9c6434', dunkStyle: 'tomahawk' },
      { name: 'Paul George', num: 13, role: 'Smooth Two-Way All-Star', speed: 85, three: 88, dunk: 86, def: 87, skin: '#8b572a', dunkStyle: 'windmill' },
    ],
  },
  {
    id: 'BKN', city: 'Brooklyn', name: 'Nets', primary: '#1e293b', secondary: '#FFFFFF',
    players: [
      { name: 'Michael Porter Jr.', num: 17, role: '6-10 Perimeter Sniper', speed: 82, three: 89, dunk: 85, def: 76, skin: '#b57b4a', dunkStyle: 'tomahawk' },
      { name: 'Julius Randle', num: 30, role: 'Bully-Ball Point-Forward', speed: 79, three: 77, dunk: 86, def: 78, skin: '#794821', dunkStyle: 'two_hand_slam' },
    ],
  },
  {
    id: 'CHA', city: 'Charlotte', name: 'Hornets', primary: '#1D1160', secondary: '#00788C',
    players: [
      { name: 'Brandon Miller', num: 24, role: 'Smooth Scoring Wing', speed: 86, three: 87, dunk: 87, def: 80, skin: '#7c4b25', dunkStyle: 'tomahawk' },
      { name: 'Naz Reid', num: 11, role: 'Stretch-Five Fan Favorite', speed: 80, three: 84, dunk: 86, def: 82, skin: '#673a18', dunkStyle: 'two_hand_slam' },
    ],
  },
  {
    id: 'CHI', city: 'Chicago', name: 'Bulls', primary: '#CE1141', secondary: '#000000',
    players: [
      { name: 'Josh Giddey', num: 3, role: '6-8 Floor General', speed: 82, three: 76, dunk: 74, def: 76, skin: '#e8be98', dunkStyle: 'finger_roll' },
      { name: 'Matas Buzelis', num: 14, role: 'High-Flying Rim Attacker', speed: 85, three: 78, dunk: 90, def: 81, skin: '#f1cbb0', dunkStyle: 'windmill' },
    ],
  },
  {
    id: 'CLE', city: 'Cleveland', name: 'Cavaliers', primary: '#860038', secondary: '#FDBB30',
    players: [
      { name: 'Donovan Mitchell', num: 45, role: 'Explosive Scoring Guard', speed: 92, three: 89, dunk: 94, def: 80, skin: '#764521', dunkStyle: 'windmill' },
      { name: 'James Harden', num: 1, role: 'Step-Back Playmaker', speed: 81, three: 88, dunk: 68, def: 72, skin: '#643817', dunkStyle: 'finger_roll' },
    ],
  },
  {
    id: 'DAL', city: 'Dallas', name: 'Mavericks', primary: '#00538C', secondary: '#B8C4CA',
    players: [
      { name: 'Cooper Flagg', num: 32, role: 'Two-Way Phenom Forward', speed: 87, three: 81, dunk: 92, def: 90, skin: '#f1cbb0', dunkStyle: 'tomahawk' },
      { name: 'Kyrie Irving', num: 11, role: 'Ankle-Breaking Handle', speed: 92, three: 92, dunk: 66, def: 72, skin: '#875427', dunkStyle: 'finger_roll' },
    ],
  },
  {
    id: 'DEN', city: 'Denver', name: 'Nuggets', primary: '#0E2240', secondary: '#FEC524',
    players: [
      { name: 'Nikola Jokic', num: 15, role: 'Point-Center Genius', speed: 74, three: 84, dunk: 65, def: 84, skin: '#f1cbb0', dunkStyle: 'finger_roll' },
      { name: 'Jamal Murray', num: 27, role: 'Clutch Shot-Maker', speed: 86, three: 88, dunk: 78, def: 76, skin: '#a36b3c', dunkStyle: 'one_hander' },
    ],
  },
  {
    id: 'DET', city: 'Detroit', name: 'Pistons', primary: '#C8102E', secondary: '#1D42BA',
    players: [
      { name: 'Cade Cunningham', num: 2, role: 'All-NBA Floor General', speed: 85, three: 84, dunk: 82, def: 82, skin: '#8c582c', dunkStyle: 'tomahawk' },
      { name: 'Jalen Duren', num: 0, role: 'Power Lob Finisher', speed: 81, three: 35, dunk: 94, def: 86, skin: '#593012', dunkStyle: 'two_hand_slam' },
    ],
  },
  {
    id: 'GSW', city: 'Golden State', name: 'Warriors', primary: '#1D428A', secondary: '#FFC72C',
    players: [
      { name: 'Stephen Curry', num: 30, role: 'Unlimited Range', speed: 91, three: 99, dunk: 46, def: 74, skin: '#c48b5a', dunkStyle: 'finger_roll' },
      { name: 'Jimmy Butler', num: 10, role: 'Playoff Dawg', speed: 84, three: 76, dunk: 84, def: 90, skin: '#6b3e1b', dunkStyle: 'tomahawk' },
    ],
  },
  {
    id: 'HOU', city: 'Houston', name: 'Rockets', primary: '#CE1141', secondary: '#C4CED4',
    players: [
      { name: 'Kevin Durant', num: 7, role: '7-Foot Bucket Machine', speed: 84, three: 92, dunk: 88, def: 85, skin: '#6a3c1a', dunkStyle: 'tomahawk' },
      { name: 'Alperen Sengun', num: 28, role: 'Post Playmaker', speed: 77, three: 68, dunk: 83, def: 82, skin: '#e8be98', dunkStyle: 'two_hand_slam' },
    ],
  },
  {
    id: 'IND', city: 'Indiana', name: 'Pacers', primary: '#002D62', secondary: '#FDBB30',
    players: [
      { name: 'Pascal Siakam', num: 43, role: 'Spin-Cycle Forward', speed: 85, three: 78, dunk: 88, def: 84, skin: '#542d10', dunkStyle: 'tomahawk' },
      { name: 'Andrew Nembhard', num: 2, role: 'Clutch Two-Way Guard', speed: 87, three: 83, dunk: 74, def: 85, skin: '#9e6739', dunkStyle: 'one_hander' },
    ],
  },
  {
    id: 'LAC', city: 'LA', name: 'Clippers', primary: '#C8102E', secondary: '#1D428A',
    players: [
      { name: 'Darius Garland', num: 10, role: 'Shifty Guard', speed: 92, three: 89, dunk: 60, def: 71, skin: '#7c4b25', dunkStyle: 'finger_roll' },
      { name: 'Brandon Ingram', num: 7, role: 'Lengthy Mid-Range Scorer', speed: 83, three: 82, dunk: 84, def: 79, skin: '#72421e', dunkStyle: 'tomahawk' },
    ],
  },
  {
    id: 'LAL', city: 'Los Angeles', name: 'Lakers', primary: '#552583', secondary: '#FDB927',
    players: [
      { name: 'Luka Doncic', num: 77, role: 'Offensive Maestro', speed: 83, three: 91, dunk: 74, def: 73, skin: '#f0c8a8', dunkStyle: 'one_hander' },
      { name: 'Austin Reaves', num: 15, role: 'Crafty Shot-Maker', speed: 85, three: 86, dunk: 75, def: 76, skin: '#f2ccb2', dunkStyle: 'one_hander' },
    ],
  },
  {
    id: 'MEM', city: 'Memphis', name: 'Grizzlies', primary: '#5D76A9', secondary: '#12173F',
    players: [
      { name: 'Cameron Boozer', num: 12, role: 'Dominant Rookie Forward', speed: 82, three: 79, dunk: 90, def: 85, skin: '#b37948', dunkStyle: 'two_hand_slam' },
      { name: 'Zach Edey', num: 14, role: '7-4 Paint Force', speed: 68, three: 45, dunk: 91, def: 89, skin: '#e8be98', dunkStyle: 'two_hand_slam' },
    ],
  },
  {
    id: 'MIA', city: 'Miami', name: 'Heat', primary: '#98002E', secondary: '#F9A01B',
    players: [
      { name: 'Giannis Antetokounmpo', num: 7, role: 'Unstoppable Freight Train', speed: 91, three: 64, dunk: 98, def: 94, skin: '#5e3414', dunkStyle: 'tomahawk' },
      { name: 'Bam Adebayo', num: 13, role: 'Switch-Everything Anchor', speed: 84, three: 66, dunk: 90, def: 93, skin: '#643817', dunkStyle: 'two_hand_slam' },
    ],
  },
  {
    id: 'MIL', city: 'Milwaukee', name: 'Bucks', primary: '#00471B', secondary: '#EEE1C6',
    players: [
      { name: 'Tyler Herro', num: 11, role: 'Perimeter Sniper', speed: 86, three: 91, dunk: 65, def: 71, skin: '#f1cbb0', dunkStyle: 'finger_roll' },
      { name: 'Myles Turner', num: 3, role: 'Shot-Blocking Stretch 5', speed: 76, three: 82, dunk: 86, def: 92, skin: '#673a18', dunkStyle: 'two_hand_slam' },
    ],
  },
  {
    id: 'MIN', city: 'Minnesota', name: 'Timberwolves', primary: '#0C2340', secondary: '#78BE20',
    players: [
      { name: 'Anthony Edwards', num: 5, role: 'Posterizer Superstar', speed: 93, three: 88, dunk: 97, def: 86, skin: '#673a18', dunkStyle: 'windmill' },
      { name: 'LaMelo Ball', num: 1, role: 'Flashy Playmaker', speed: 89, three: 87, dunk: 77, def: 73, skin: '#b57b4a', dunkStyle: 'one_hander' },
    ],
  },
  {
    id: 'NOP', city: 'New Orleans', name: 'Pelicans', primary: '#0C2340', secondary: '#C8102E',
    players: [
      { name: 'Zion Williamson', num: 1, role: 'Human Highlight Dunker', speed: 88, three: 58, dunk: 98, def: 77, skin: '#693c19', dunkStyle: 'windmill' },
      { name: 'Trey Murphy III', num: 25, role: 'High-Flying 3&D Wing', speed: 85, three: 88, dunk: 90, def: 82, skin: '#875327', dunkStyle: 'tomahawk' },
    ],
  },
  {
    id: 'NYK', city: 'New York', name: 'Knicks', primary: '#006BB6', secondary: '#F58426',
    players: [
      { name: 'Jalen Brunson', num: 11, role: 'Finals MVP Floor General', speed: 89, three: 90, dunk: 52, def: 74, skin: '#8b572a', dunkStyle: 'finger_roll' },
      { name: 'Karl-Anthony Towns', num: 32, role: '7-Foot Sharpshooter', speed: 77, three: 89, dunk: 86, def: 80, skin: '#9d6637', dunkStyle: 'two_hand_slam' },
    ],
  },
  {
    id: 'OKC', city: 'Oklahoma City', name: 'Thunder', primary: '#007AC1', secondary: '#EF3B24',
    players: [
      { name: 'Shai Gilgeous-Alexander', num: 2, role: 'MVP Slasher & Mid-Range', speed: 92, three: 84, dunk: 85, def: 88, skin: '#895629', dunkStyle: 'one_hander' },
      { name: 'Chet Holmgren', num: 7, role: 'Unicorn Rim Protector', speed: 79, three: 83, dunk: 89, def: 94, skin: '#f2ccb2', dunkStyle: 'two_hand_slam' },
    ],
  },
  {
    id: 'ORL', city: 'Orlando', name: 'Magic', primary: '#0077C0', secondary: '#C4CED4',
    players: [
      { name: 'Paolo Banchero', num: 5, role: 'All-Star Point Forward', speed: 84, three: 79, dunk: 90, def: 82, skin: '#9b6436', dunkStyle: 'tomahawk' },
      { name: 'Franz Wagner', num: 22, role: 'Versatile Euro Wing', speed: 84, three: 81, dunk: 84, def: 85, skin: '#f0c8a8', dunkStyle: 'one_hander' },
    ],
  },
  {
    id: 'PHI', city: 'Philadelphia', name: '76ers', primary: '#006BB6', secondary: '#ED174C',
    players: [
      { name: 'LeBron James', num: 23, role: 'The King All-Around Icon', speed: 86, three: 83, dunk: 94, def: 85, skin: '#6b3e1b', dunkStyle: 'tomahawk' },
      { name: 'Tyrese Maxey', num: 0, role: 'Lightning-Fast Guard', speed: 96, three: 90, dunk: 76, def: 77, skin: '#7b4922', dunkStyle: 'one_hander' },
    ],
  },
  {
    id: 'PHX', city: 'Phoenix', name: 'Suns', primary: '#1D1160', secondary: '#E56020',
    players: [
      { name: 'Devin Booker', num: 15, role: 'Pure Scoring Guard', speed: 88, three: 89, dunk: 79, def: 76, skin: '#b37948', dunkStyle: 'one_hander' },
      { name: 'Jalen Green', num: 4, role: 'Explosive Rim Rocker', speed: 94, three: 82, dunk: 95, def: 74, skin: '#9c6434', dunkStyle: 'windmill' },
    ],
  },
  {
    id: 'POR', city: 'Portland', name: 'Trail Blazers', primary: '#E03A3E', secondary: '#000000',
    players: [
      { name: 'Ja Morant', num: 1, role: 'Skywalker Guard', speed: 96, three: 77, dunk: 97, def: 74, skin: '#865326', dunkStyle: 'windmill' },
      { name: 'Damian Lillard', num: 0, role: 'Logo Three Legend', speed: 89, three: 93, dunk: 74, def: 70, skin: '#824f23', dunkStyle: 'one_hander' },
    ],
  },
  {
    id: 'SAC', city: 'Sacramento', name: 'Kings', primary: '#5A2D81', secondary: '#63727A',
    players: [
      { name: 'Zach LaVine', num: 8, role: 'Slam Dunk Champion', speed: 91, three: 87, dunk: 95, def: 73, skin: '#b37948', dunkStyle: 'windmill' },
      { name: 'Domantas Sabonis', num: 11, role: 'Triple-Double Engine', speed: 77, three: 72, dunk: 83, def: 82, skin: '#f1cbb0', dunkStyle: 'two_hand_slam' },
    ],
  },
  {
    id: 'SAS', city: 'San Antonio', name: 'Spurs', primary: '#1e293b', secondary: '#C4CED4',
    players: [
      { name: 'Victor Wembanyama', num: 1, role: 'Alien 7-4 Phenom', speed: 83, three: 83, dunk: 96, def: 99, skin: '#784822', dunkStyle: 'two_hand_slam' },
      { name: "De'Aaron Fox", num: 4, role: 'Fastest Guard in NBA', speed: 97, three: 82, dunk: 86, def: 83, skin: '#74431e', dunkStyle: 'tomahawk' },
    ],
  },
  {
    id: 'TOR', city: 'Toronto', name: 'Raptors', primary: '#CE1141', secondary: '#000000',
    players: [
      { name: 'Kawhi Leonard', num: 2, role: 'The Klaw Two-Way MVP', speed: 85, three: 88, dunk: 89, def: 95, skin: '#643817', dunkStyle: 'tomahawk' },
      { name: 'Scottie Barnes', num: 4, role: 'All-Around Point Forward', speed: 85, three: 77, dunk: 89, def: 87, skin: '#71411d', dunkStyle: 'windmill' },
    ],
  },
  {
    id: 'UTA', city: 'Utah', name: 'Jazz', primary: '#002B5C', secondary: '#F9A01B',
    players: [
      { name: 'Lauri Markkanen', num: 23, role: '7-Foot Finisher & Sniper', speed: 81, three: 88, dunk: 87, def: 77, skin: '#f2ccb2', dunkStyle: 'tomahawk' },
      { name: 'Jaren Jackson Jr.', num: 20, role: 'DPOY Stretch Big', speed: 80, three: 80, dunk: 88, def: 95, skin: '#6a3c19', dunkStyle: 'two_hand_slam' },
    ],
  },
  {
    id: 'WAS', city: 'Washington', name: 'Wizards', primary: '#002B5C', secondary: '#E31837',
    players: [
      { name: 'Trae Young', num: 11, role: 'Deep 3PT Maestro', speed: 91, three: 91, dunk: 42, def: 64, skin: '#8d5524', dunkStyle: 'finger_roll' },
      { name: 'Anthony Davis', num: 3, role: 'Two-Way Dominant Big', speed: 80, three: 64, dunk: 93, def: 96, skin: '#74431f', dunkStyle: 'two_hand_slam' },
    ],
  },
  {
    id: 'HTL', city: 'Heights', name: 'Legends (99 OVR)', primary: '#D97706', secondary: '#FEF08A',
    players: [
      { name: 'Coleman Tokar', num: 1, role: '99 OVR Super-All-Around', speed: 99, three: 99, dunk: 99, def: 99, skin: '#f1cbb0', dunkStyle: 'windmill' },
      { name: 'James Kravitz', num: 24, role: '99 OVR Towering Phenom', speed: 99, three: 99, dunk: 99, def: 99, skin: '#e8be98', dunkStyle: 'tomahawk', heightScale: 1.24 },
    ],
  },
  {
    id: 'ALG', city: 'Algebra', name: 'Titans (99 OVR)', primary: '#0284C7', secondary: '#BAE6FD',
    players: [
      { name: 'Kyle Baker', num: 7, role: '99 OVR Unstoppable Guard', speed: 99, three: 99, dunk: 99, def: 99, skin: '#f0c8a8', dunkStyle: 'windmill' },
      { name: 'James Kravitz', num: 24, role: '99 OVR Towering Phenom', speed: 99, three: 99, dunk: 99, def: 99, skin: '#e8be98', dunkStyle: 'tomahawk', heightScale: 1.24 },
    ],
  },
];

export function getTeamById(id: string): TeamDef {
  return NBA_TEAMS.find((t) => t.id === id) || NBA_TEAMS[0];
}
