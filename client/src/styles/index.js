const styles = {
  // general
  headText: 'font-display font-bold uppercase text-ink sm:text-7xl text-5xl leading-none',

  // battleground page
  battlegroundContainer: 'relative min-h-screen bg-ash cast-grain flex-col py-12 px-4 text-ink',
  battleGroundsWrapper: 'flex-wrap mt-10 max-w-[1200px]',
  battleGroundCard: 'sm:w-[420px] w-full h-[260px] m-4 cursor-pointer border-[3px] border-ink shadow-cast bg-ink',
  battleGroundCardImg: 'w-full h-full object-cover',
  battleGroundCardText: 'font-display font-bold uppercase text-2xl text-plate-ink',

  // Game page
  gameContainer: 'w-screen min-h-screen bg-cover bg-no-repeat bg-center flex-col',

  // player info component
  playerHealth: 'flex flex-row items-center bg-ink/85 border-[3px] border-ink p-2 sm:min-w-[512px] min-w-[312px] sm:min-h-[48px] min-h-[40px] mx-3',
  playerHealthBar: 'sm:w-4 w-2 sm:h-7 h-5',
  playerMana: 'w-14 h-14 bg-ink text-plate-ink figure font-semibold text-2xl border-[3px] border-ink cursor-default',
  playerInfo: 'font-body font-medium',
  playerInfoSpan: 'font-semibold',

  // custom button component
  btn: 'btn-primary w-fit',

  // custom input component
  label: 'font-body font-medium text-base text-ink mb-2',
  input: 'bg-ash-2 text-ink placeholder:text-ink-muted border-2 border-ink shadow-well p-3 sm:max-w-[60%] max-w-full focus-visible:outline-ember-focus',

  // gameInfo component
  gameInfoIconBox: 'absolute right-2 top-1/2',
  gameInfoIcon: 'bg-plate text-ink border-[3px] border-ink shadow-cast-sm w-11 h-11 cursor-pointer',
  gameInfoSidebar: 'absolute z-20 p-8 right-0 top-0 h-screen w-[420px] max-w-full bg-ash cast-grain border-l-[3px] border-ink flex-col transition-transform ease-out duration-200',
  gameInfoSidebarCloseBox: 'flex justify-end mb-8',
  gameInfoSidebarClose: 'btn-secondary !px-3 !py-1 cursor-pointer',
  gameInfoHeading: 'font-display font-bold uppercase text-ink text-4xl',
  gameInfoText: 'font-body text-ink-2 text-base mb-3 pb-3 border-b border-ash-3',

  // common
  flexCenter: 'flex items-center justify-center',
  flexBetween: 'flex justify-between items-center',

  // alert
  info: 'text-ink bg-plate',
  success: 'text-ink bg-plate',
  failure: 'text-ember-focus bg-plate',
  alertContainer: 'fixed z-30 top-5 left-0 right-0 px-4',
  alertWrapper: 'flex items-center gap-2 px-4 py-3 border-[3px] border-ink shadow-cast-sm font-body font-medium text-base max-w-[640px] ',
  alertIcon: 'flex-shrink-0 inline w-6 h-6 mr-2',
};

export default styles;
