import { FrameTrace } from './render/frameTrace'
import { command,preferences } from './input/preferences'
import { confirmChange,settings,navigatePad } from './ui/navigation'
import { QualityControl, profiles, type Profile } from './render/quality'
import { graphics, readGraphics, resolveProfile } from './render/graphics'
import { NO_REFLECTION } from './render/layers'
import { graphicsFailure, openGraphics, savedQuality } from './ui/graphics'
import { chargedKind, FULL_CHARGE_SECONDS, ShotBuffer } from './input/release'
import { drills, slotLayouts, type Drill } from './game/practice'
import { GameSession } from './game/session'
import { TEAMS } from './game/teams'
import { champion, record as recordResult, type Competition } from './game/season'
import { goalAppeal, threeStars, type GoalFacts } from './game/stars'
import { Commentator } from './audio/commentary'
import { rumble, type Rumble } from './input/rumble'
import { LightShow } from './arena/lightShow'
import { TrophyScene } from './arena/trophy'
import { ShowDirector, INTRO_SECONDS, TROPHY_SECONDS, type Scene as ShowScene } from './render/show'
import { Lineups } from './ui/lineups'
import { loadCompetition, openSeason, saveCompetition } from './ui/season'
import { boardsSDF } from './physics/geometry'
import type { Link } from './net/link'
import { Timeline } from './net/mirror'
import { PHASES, readDeed, readEvent, readFrame, readHeld, readStats, showFrame, writeEvent, writeFrame, writeHeld, writeStats, type Deed, type EventName } from './net/protocol'
import { isClub, notice, openOnline, takeInvite } from './ui/online'
import {
  Scene,
  type Light,
  type Object3D,
  Mesh,
  CylinderGeometry,
  MeshStandardMaterial,
  MeshBasicMaterial,
  RingGeometry,
  PointLight,
  Vector3,
} from 'three'
import { createRenderer, GpuTimer, onGraphicsLost, requestedRenderer } from './render/renderer'
import { createOrbitCamera } from './render/camera'
import { FollowCamera, CAMERA_MODES, readDistances, type CameraMode } from './render/followCamera'
import { setupLighting } from './render/lighting'
import { PostProcessing } from './render/postfx'
import { buildRink } from './arena/rink'
import { buildNets,NetResponse } from './arena/nets'
import { Engine } from './core/engine'
import { KeyboardMouseInput } from './input/keyboardMouse'
import { ClassicKeyboardInput } from './input/classicKeyboard'
import { PlayerSwitcher } from './input/switching'
import { autoShotTarget, pickOpenMate, leadPoint } from './ai/targeting'
import type { ControlScheme } from './ui/menus'
import { PlayerVisual } from './players/playerVisual'
import type { AnimController } from './players/animController'
import { DIFFICULTIES } from './ai/skaterBrain'
import { buildCrowd } from './arena/crowd'
import { Sound } from './audio/sound'
import { GamepadInput } from './input/gamepad'
import { Menu, PauseMenu, type GameMode, type MenuResult } from './ui/menus'
import { emptyIntent,rotateMove } from './input/intent'
import { PUCK, GOAL } from './config'
import { loadArenaModels, loadPlayerModel } from './core/assets'
import { buildBenches } from './arena/benches'
import { Officials } from './arena/officials'
import { Scoreboard } from './arena/scoreboard'
import type { SkaterBody } from './physics/skaterBody'
import { speedTest, speedTestSkips } from './ui/speedTest'
import { ReplayDirector, ReplayRecorder } from './render/replay'
import { readPad } from './input/gamepad'

import { IceEffects } from './render/iceEffects'
import { clubs, exhibition, results } from './ui/exhibition'
import type { Club } from './game/clubs'

async function start() {
  const container = document.getElementById('app')!
  const badge = document.getElementById('backend-badge')!
  const loading = document.getElementById('loading')!
  const banner = document.getElementById('hud-banner')!
  const chargeFill = document.getElementById('charge-fill')!

  const [{ renderer, status }, playerModel, arenaModel] = await Promise.all([
    createRenderer(container, requestedRenderer(location.search, graphics.renderer)),
    loadPlayerModel(),
    loadArenaModels(),
  ])
  if (speedTestSkips(status)) return
  const scene = new Scene()

  const params = new URLSearchParams(window.location.search)
  const trace = params.has('profile') ? new FrameTrace() : null
  const manualClock = import.meta.env.DEV && params.has('manualClock')
  // tests of the game itself skip the slow software drawing
  const drawn = !(import.meta.env.DEV && params.has('nodraw'))
  const useOrbit = params.get('cam') !== null

  const follow = new FollowCamera()
  follow.distance = readDistances(localStorage.getItem('hockey.cameraDistance'))
  // camera view: URL param (headless verification) > saved preference
  const camParam = params.get('camview')
  const camSaved = localStorage.getItem('hockey.camera')
  for (const v of [camSaved, camParam]) {
    if (v && (CAMERA_MODES as string[]).includes(v)) follow.mode = v as CameraMode
  }
  const orbit = useOrbit ? createOrbitCamera(renderer.domElement) : null
  const camera = orbit ? orbit.camera : follow.camera

  const house = setupLighting(scene, manualClock ? 256 : 1024)
  let keyLight = house.key
  let dimmed = 0
  const iceEffects = new IceEffects(scene)
  const rink = buildRink(iceEffects.marks.texture)
  camera.layers.enable(NO_REFLECTION)
  rink.watch(camera)
  scene.add(rink.group)
  const nets=buildNets()
  const response=new NetResponse(nets)
  scene.add(nets)
  const scoreboard = new Scoreboard()
  const crowd = buildCrowd(arenaModel, scoreboard.ribbon)
  const benches = buildBenches(arenaModel, playerModel)
  const lightShow = new LightShow()
  const trophy = new TrophyScene()
  scene.add(crowd.group, scoreboard.group, benches.group, lightShow.group, trophy.group)

  // ---- teams: bodies + visuals; human controls team 0
  const seed = Number(params.get('seed') ?? crypto.getRandomValues(new Uint32Array(1))[0]) >>> 0
  const difficulty = DIFFICULTIES[params.get('difficulty') ?? 'medium'] ?? DIFFICULTIES.medium!
  const period = Number(params.get('period'))
  const session = new GameSession(seed, difficulty, Number.isFinite(period) && period > 0 ? period : 180)
  const { world, match, teams: teamSkaters, goalies, keepers: goalieBrains } = session
  const visuals = new Map<SkaterBody, PlayerVisual>()
  const sweaterOf = new Map<SkaterBody, number>()
  // place on the club's roster
  const slotOf = new Map<SkaterBody, number>()
  const sides = [clubs[0]!, clubs[1]!] as [Club, Club]
  const nameOf = (body: SkaterBody) => sides[world.teamOf.get(body)!].roster[slotOf.get(body)!]!.name
  const numbers = [0,0]
  for (const body of [...world.skaters,...session.extras]) {
    const def = TEAMS[world.teamOf.get(body)!]
    const team = world.teamOf.get(body)!
    const index=numbers[team]!
    numbers[team]=index+1
    const number = [19,12,88,4,27,31,9][index]!
    sweaterOf.set(body, number)
    slotOf.set(body, index)
    const visual = new PlayerVisual(def.colors,world.blockers.has(body),playerModel,number,def.name)
    visuals.set(body, visual)
    scene.add(visual.group)
  }

  // referee and linesmen: scenery that skates, never part of the simulation
  const officials = new Officials()
  const officialVisuals = playerModel ? officials.bodies.map((_, i) => new PlayerVisual(
    { jersey: 0x14161a, pants: 0x14161a, accent: 0x14161a, skin: 0xd9a37e }, false, playerModel, [7, 44, 58][i]!, '', i ? 'linesman' : 'referee')) : []
  for (const visual of officialVisuals) scene.add(visual.group)
  const onIce: SkaterBody[] = []
  const cast = [...visuals.values(), ...officialVisuals]
  const recorder = new ReplayRecorder([...visuals.keys(), ...officials.bodies.slice(0, officialVisuals.length)], officials.bodies)
  const director = new ReplayDirector(recorder, () => { for (const visual of cast) visual.anim.reset() })
  const show = new ShowDirector([...visuals.keys()].map(b => ({ team: world.teamOf.get(b)!, slot: slotOf.get(b)! })), () => { for (const visual of cast) visual.anim.reset() })
  const lineups = new Lineups()
  const voice = new Commentator()
  // goals of this match, for the season's scorers and the best-goals reel
  const goals: { team: 0 | 1, slot: number, name: string, side: 1 | -1, facts: GoalFacts, clip: ReplayRecorder | null }[] = []
  // animation triggers are played now and kept for the replay
  const act = (body: SkaterBody, play: (anim: AnimController) => void) => {
    const anim = visuals.get(body)?.anim
    if (anim) play(anim)
    recorder.act(body, anim => { if (anim) play(anim) })
  }

  // P1 input: both schemes instantiated, one active at a time
  const input = new KeyboardMouseInput(camera)
  const classic = new ClassicKeyboardInput()
  let scheme: ControlScheme = params.get('controls') === 'classic' ? 'classic' : 'mouse'
  const activeInput = () => (scheme === 'classic' ? classic : input)
  const switcher = new PlayerSwitcher(teamSkaters[0], () => match.defendsOf(0))
  let controlled = switcher.current
  world.intents.set(controlled, activeInput().intent)

  // controlled-player indicator ring
  const controlRing = new Mesh(
    new RingGeometry(0.5, 0.62, 32),
    new MeshBasicMaterial({ color: 0x66aaff, transparent: true, opacity: 0.7 }),
  )
  controlRing.rotation.x = -Math.PI / 2
  controlRing.position.y = 0.012
  scene.add(controlRing)

  const puckMesh = new Mesh(
    new CylinderGeometry(PUCK.radius, PUCK.radius, PUCK.height, 24),
    new MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.35, metalness: 0.1 }),
  )
  puckMesh.castShadow = true
  puckMesh.scale.setScalar(2.2)
  scene.add(puckMesh)
  const locator = new Mesh(new RingGeometry(0.21,0.25,32),
    new MeshBasicMaterial({color:0x083855, transparent:true, opacity:0.62}))
  locator.rotation.x = -Math.PI / 2
  scene.add(locator)

  const aimRing = new Mesh(
    new RingGeometry(0.28, 0.36, 32),
    new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 }),
  )
  aimRing.rotation.x = -Math.PI / 2
  aimRing.position.y = 0.01
  scene.add(aimRing)

  const goalLights = new Map<1 | -1, PointLight>()
  for (const side of [1, -1] as const) {
    const light = new PointLight(0xff2222, 0, 12)
    light.position.set(side * (GOAL.lineX + 1.5), 1.5, 0)
    scene.add(light)
    goalLights.set(side, light)
  }

  world.onRelease = (body,kind)=>act(body,anim=>anim.playShot(kind))
  world.onReceive = body=>act(body,anim=>anim.receive())
  world.onPoke = body=>act(body,anim=>anim.playPoke())

  let bannerUntil = 0
  let goalAt = -Infinity
  let goalBy: 0 | 1 = 0
  let replayed = true
  let replayClock = 0 // seconds spent in replays, which the match clock never sees
  const detail = document.getElementById('hud-detail')!
  const showBanner = (text: string, seconds: number, small = '') => {
    banner.textContent = text
    detail.textContent = small
    banner.classList.add('show')
    bannerUntil = session.elapsed + seconds
  }

  // controller vibration for the person holding it
  const shake = (body: SkaterBody | null, kind: Rumble) => {
    if (!paused && (mode === '2p' ? body === controlled2 : padInUse && mode !== 'demo' && body === controlled)) rumble(kind)
  }
  const facts = (team: 0 | 1, body?: SkaterBody | null, assist?: SkaterBody) => ({
    club: sides[team].name, other: sides[1 - team]!.name, player: body ? nameOf(body) : 'the shooter', assist: assist && nameOf(assist),
    score: [match.score[0], match.score[1]] as const, names: [sides[0].name, sides[1].name] as const, period: match.period })
  const beams = (team: 0 | 1): [number, number] => [sides[team].jersey, sides[team].accent]
  let lastShot = { distance: 0, oneTimer: false }

  match.onEvent = (e) => {
    switch (e.type) {
      case 'goal': {
        const club = TEAMS[e.scoringTeam ?? 0].name
        const by = e.scoringTeam ?? 0
        if (match.shootout) voice.say('shootoutGoal', facts(by))
        else {
          voice.say('goal', facts(by, e.scorer, e.assist))
          goals.push({ team: by, slot: e.scorer ? slotOf.get(e.scorer)! : -1, name: e.scorer ? nameOf(e.scorer) : club, side: match.attackDirOf(by), clip: null,
            facts: { ...lastShot, passes: e.assist ? 1 : 0, winner: false, late: match.period > 2 && match.clock < match.options.periodSeconds / 4 } })
        }
        if (!preferences.reduced) lightShow.start('goal', beams(by), 2.8, match.attackDirOf(by) * GOAL.lineX, 0)
        if (mode === '2p' || padInUse) rumble(by === (mode === '2p' ? 1 : me) ? 'goal' : 'conceded')
        showBanner('GOAL!', 2.6, [e.powerPlay ? 'POWER PLAY' : '', e.scorer ? `${club} #${sweaterOf.get(e.scorer)} ${nameOf(e.scorer).toUpperCase()}` : club,
          e.assist ? `ASSIST ${nameOf(e.assist).toUpperCase()}` : ''].filter(Boolean).join(' · '))
        recorder.mark()
        replayed = false
        const side = match.defendsOf(e.scoringTeam === 0 ? 1 : 0)
        goalLights.get(side)!.intensity = 60
        goalAt = session.elapsed
        sound.goalHorn()
        goalBy = e.scoringTeam ?? 0
        crowd.setExcitement(1, goalBy)
        crowd.setFlashes(0.8)
        break
      }
      case 'delayed_penalty':
        showBanner('DELAYED PENALTY', 1.6, TEAMS[e.penalty!.team].name)
        break
      case 'penalty':
        showBanner(e.penalty!.foul, 1.8, `${TEAMS[e.penalty!.team].name} #${sweaterOf.get(e.penalty!.body)} ${nameOf(e.penalty!.body).toUpperCase()} · ${Math.round(e.penalty!.remaining)} SECONDS`)
        sound.whistle()
        voice.say('penalty', { ...facts(e.penalty!.team, e.penalty!.body), foul: e.penalty!.foul })
        break
      case 'penalty_over':
        showBanner('PENALTY OVER', 1.4, TEAMS[e.penalty!.team].name)
        voice.say('penaltyOver', facts(e.penalty!.team))
        break
      case 'offside':
        showBanner('OFFSIDE', 1.6)
        voice.say('offside')
        sound.whistle()
        break
      case 'icing':
        showBanner('ICING', 1.6)
        voice.say('icing')
        sound.whistle()
        break
      case 'cover':
        showBanner('PUCK COVERED', 1.6)
        voice.say('cover', { player: 'The goalie' })
        sound.whistle()
        break
      case 'net':
        showBanner('PUCK ON NET', 1.6)
        sound.whistle()
        break
      case 'period_end':
        showBanner(match.isOvertime() ? 'SHOOTOUT' : match.period === 3 ? (match.score[0] === match.score[1] ? 'TIED' : 'FINAL') : `END OF PERIOD ${match.period}`, 3)
        sound.whistle()
        if (match.period < 3 || match.score[0] === match.score[1] && match.period === 3) voice.say('periodEnd', facts(0))
        break
      case 'period_start':
        iceEffects.reset() // resurfaced between periods
        showBanner(match.isOvertime() ? 'OVERTIME' : `PERIOD ${match.period}`, 2)
        voice.say(match.isOvertime() ? 'overtime' : 'periodStart', facts(0))
        break
      case 'puck_drop':
        recorder.clear()
        sound.crowdSwell(0.18, 1.5)
        crowd.setFlashes(0.12)
        break
      case 'game_over': {
        const [a, b] = match.score
        if (!document.querySelector('#menu.hidden')) { restart(); return }
        paused = true
        // A clinching shootout goal emits both events on the same tick.
        if (goalAt !== session.elapsed) sound.goalHorn()
        finish(a > b ? 0 : 1)
        break
      }
    }
  }

  // Final screen: stars, best goals, and the way back to a cup or season.
  function finish(winner: 0 | 1) {
    voice.say('final', facts(winner))
    crowd.setFlashes(0.6)
    const [a, b] = match.score
    // the goal that put the winner out of reach
    const decider = goals.filter(g => g.team === winner)[Math.min(a, b)]
    if (decider) decider.facts.winner = true
    const best = goals.filter(g => g.clip).sort((x, y) => goalAppeal(y.facts) - goalAppeal(x.facts)).slice(0, 3)
    const stars = threeStars(match.ledger.people, winner).map(s => ({ name: nameOf(s.who), club: sides[s.stats.team].name, line: s.line }))
    const cup = competition
    if (cup) {
      recordResult(cup, a, b, match.shootout ? 'SO' : match.isOvertime() ? 'OT' : '',
        goals.filter(g => g.slot >= 0).map(g => ({ club: clubs.indexOf(sides[g.team]), player: g.slot })))
      saveCompetition(cup)
    }
    results(TEAMS.map(t => t.name), [a, b], match.statistics(), stars, {
      next: cup ? ['CONTINUE', () => {
        const won = champion(cup) === cup.club
        const back = () => { pauseMenu.onExit?.(); openSeason(seasonHost) }
        if (won) startShow('trophy', back)
        else back()
      }] : ['REMATCH', () => online ? askRematch() : restart()],
      exit: () => pauseMenu.onExit?.(),
      reel: best.length ? done => playReel(best, done) : undefined,
    })
  }

  // scoreboard elements
  const sbA = document.getElementById('sb-a')!
  const sbB = document.getElementById('sb-b')!
  const sbClock = document.getElementById('sb-clock')!
  const sbLive = document.getElementById('sb-live')!
  const targetRing = new Mesh(new RingGeometry(0.54,0.61,32),new MeshBasicMaterial({color:0xffa629}))
  targetRing.rotation.x = -Math.PI/2
  scene.add(targetRing)
  for (const ring of [controlRing, locator, aimRing, targetRing]) ring.layers.set(NO_REFLECTION)
  const sbPeriod = document.getElementById('sb-period')!

  const post = new PostProcessing(renderer, scene, camera)
  const gpuTimer = new GpuTimer(renderer, status.gpuTiming)

  const queued = new ShotBuffer()
  const padQueue = new ShotBuffer()
  const padQueue2 = new ShotBuffer()

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
  })

  // ---- game mode: menu-driven; `?ai=1` forces demo (soak tests),
  // `?menu=0` skips the menu straight into 1P (drive tests)
  let mode: GameMode = 'demo'
  const menu = new Menu()
  let tier = 'Medium'
  let preset: Profile = profiles.Medium
  let playerDetail = 1
  // the next frame draws everything once, see drawEverything()
  let fresh = false
  let glassShakes = true
  // three.js cannot resize a shadow texture that is in use: WebGPU would reject
  // every later frame because of the deleted one, and the screen stays black.
  // A new light brings a new texture, and its materials forget the old one.
  const resizeShadow = (size: number) => {
    const old = keyLight
    if (old.shadow.map) {
      keyLight = old.clone()
      scene.remove(old, old.target)
      scene.add(keyLight, keyLight.target)
      old.dispose()
    }
    keyLight.shadow.mapSize.setScalar(size)
  }
  const applyGraphics = () => {
    const profile = resolveProfile(preset, graphics, devicePixelRatio)
    if (keyLight.shadow.mapSize.x !== profile.shadow) resizeShadow(profile.shadow)
    rink.setReflection(profile.reflection)
    lightShow.enabled = glassShakes = profile.effects
    if (!profile.effects) lightShow.reset()
    crowd.setExtras(profile.effects)
    crowd.setDensity(profile.fans)
    iceEffects.sprayAmount = profile.spray
    iceEffects.marks.resize(profile.marks)
    playerDetail = profile.detail
    fresh = true
    post.configure(profile)
    renderer.setPixelRatio(profile.scale)
    renderer.setSize(innerWidth,innerHeight)
    badge.hidden = graphics.display === 'Off'
    gpuTimer.enabled = graphics.display === 'Detailed' || !!trace
  }
  const quality = new QualityControl((profile,level) => {
    tier = level
    preset = profile
    applyGraphics()
  })
  quality.choose(savedQuality())
  // Fixed settings for this page only: nothing here is saved.
  const speed = speedTest(status, step => {
    Object.assign(graphics, readGraphics(null), { display: 'Detailed' }, step.set)
    preferences.replays = false
    gpuTimer.milliseconds = 0
    quality.choose(step.level)
  })
  document.addEventListener('click', e => {
    if (e.target instanceof Element && e.target.closest('[data-action=graphics]'))
      openGraphics({ status, changed: applyGraphics, quality: level => quality.choose(level) })
  })
  const setup = exhibition(() => sound.mix())
  settings()
  world.onCheck = checker => act(checker,anim=>anim.playCheck())
  const shakeGlass = (x: number, z: number, strength: number) => {
    if (!glassShakes || preferences.reduced) return
    rink.shakeGlass(x, z, strength)
    recorder.act(null, () => rink.shakeGlass(x, z, strength))
  }
  world.onStumble = victim => {
    act(victim,anim=>anim.playStumble())
    shake(victim, 'hitTaken')
    const { x, z } = victim.pos
    if (boardsSDF(x, z) < -1.6) return
    shakeGlass(x, z, 1)
    sound.boardHit(24, x / 30)
  }
  world.onAction = (kind, team, body) => {
    if (match.phase !== 'play') return
    sound.action(kind,world.lastSave)
    if (kind === 'Hits') { shake(body, 'hitGiven'); voice.say('hit', facts(team, body)) }
    else if (kind === 'Saves') { shake(body, 'save'); voice.say('save', facts(team, body)) }
    else if (kind === 'Interceptions') voice.say('steal', facts(team, body))
    else if (kind === 'Passes') shake(body, 'pass')
    else if (kind === 'Completed') shake(body, 'receive')
    else if (kind === 'Shots') {
      shake(body, world.lastShot === 'slap' ? 'slap' : 'shot')
      voice.say('shot', facts(team, body))
      lastShot = { oneTimer: world.lastShot === 'oneTimer', distance: Math.hypot(match.attackDirOf(team) * GOAL.lineX - body.pos.x, body.pos.z) }
    }
  }
  world.puck.onMesh=(x,y,z,speed)=>{
    if (preferences.reduced) return
    response.impact(x,y,z,speed)
    recorder.act(null,() => response.impact(x,y,z,speed))
  }
  world.puck.onPost = () => {
    sound.post()
    if (match.phase === 'play') voice.say('post')
    if (mode === '2p' || padInUse) rumble('post')
  }
  if (params.get('ai') !== null) {
    menu.hide()
  } else if (params.get('menu') === '0') {
    mode = '1p'
    menu.hide()
  }

  // ---- audio (starts on first user gesture)
  const sound = new Sound()
  const resumeAudio = () => sound.resume()
  window.addEventListener('pointerdown', e => {
    resumeAudio()
    if (e.target instanceof Element && e.target.closest('button')) sound.menuClick()
  })
  window.addEventListener('keydown', resumeAudio)
  world.puck.onBoardHit = (speed, x, z) => {
    sound.boardHit(speed, x / 30)
    if (speed > 9) shakeGlass(x, z, speed / 32)
  }

  // ---- player 2 (gamepad)
  const pad = new GamepadInput()
  const switcher2 = new PlayerSwitcher(teamSkaters[1], () => match.defendsOf(1))
  let controlled2 = switcher2.current

  // ---- online: the host's computer runs the match. The guest sends controls
  // and shows the pictures and events that come back.
  let online: { link: Link, host: boolean, line: Timeline, waiting?: HTMLDialogElement, rematch: [boolean, boolean] } | null = null
  // the team steered with this computer's own controls
  let me: 0 | 1 = 0
  const guest = () => !!online && !online.host
  const roster = [...visuals.keys()]
  // controls of the other person, on the host
  const remote = { intent: emptyIntent(), aimed: false, charge: 0, count: -1, at: 0, deeds: [] as Deed[] }
  const forgetRemote = () => {
    Object.assign(remote.intent, emptyIntent(), { facing: undefined, stickAim: undefined, trackPuck: false })
    remote.deeds.length = remote.charge = 0
  }
  const twoPeople = () => mode === '2p' || mode === 'online'

  function restart(period?: number) {
    endShow()
    endReplay()
    voice.hush()
    lightShow.reset()
    goals.length = 0
    if (online) {
      online.waiting?.remove()
      online.rematch.fill(false)
      outbox.length = 0
    }
    announce(period)
    crowd.setFlashes(0)
    replayed = true
    recorder.clear()
    setPaused(false)
    banner.classList.remove('show')
    bannerUntil = 0
    goalAt = -Infinity
    for (const light of goalLights.values()) light.intensity = 0
    crowd.setExcitement(0)
    iceEffects.reset()
    officials.reset()
    response.reset()
    for (const visual of visuals.values()) visual.anim.reset()
    swapControlled(switcher.reset())
    world.intents.set(controlled2, emptyIntent())
    controlled2 = switcher2.reset()
    if (twoPeople()) world.intents.set(controlled2, mode === '2p' ? pad.intent : remote.intent)
    forgetRemote()
    online?.line.clear()
    session.drill = mode === 'practice' ? (document.querySelector<HTMLSelectElement>('#drill')!.value as Drill) : null
    session.restart(period)
    if (mode === 'shootout') match.beginShootout()
    for (const [body, visual] of visuals) visual.group.visible = world.skaters.includes(body)
    if (session.drill) {
      showBanner(drills[session.drill], 1.2)
      if (!orbit) {
        follow.update(4, controlled.pos, world.puck.pos, match.defendsOf(0))
        camera.updateMatrixWorld()
      }
    }
  }
  // the cup or season this match belongs to
  let competition: Competition | null = null
  const seasonHost = {
    options: () => {
      const r = menu.result('1p')
      return { club: setup.home.selectedIndex, difficulty: r.difficulty, period: r.periodSeconds, rules: setup.rules.value as Competition['rules'] }
    },
    play: (c: Competition, opponent: number) => {
      menu.hide()
      begin({ ...menu.result('1p'), difficulty: c.difficulty, periodSeconds: c.period }, [c.club, opponent], c.rules, c)
    },
  }
  document.querySelector('#menu [data-action=season]')!.addEventListener('click', () => openSeason(seasonHost))
  // ---- online match: set-up, pause, rematch and the end
  const findFriend = (invite: string | null = null) => openOnline(setup.home.selectedIndex, ({ link, host, club, rival }) => {
    online = { link, host, line: new Timeline(), rematch: [false, false] }
    me = host ? 0 : 1
    remote.count = -1
    link.onClose = () => {
      leaveOnline()
      if (document.querySelector('#menu.hidden')) pauseMenu.onExit?.()
      document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(d => { d.close(); d.remove() })
      notice('CONNECTION LOST', 'The other player left, or the connection broke.', 'MAIN MENU', () => {})
    }
    link.onTrouble = trouble => { if (trouble) showBanner('CONNECTION TROUBLE', 4) }
    link.onMessage = receive
    link.onState = data => {
      if (host) {
        const held = readHeld(data)
        if (!held || held.count <= remote.count) return
        const { count, charge, stick, track, ...move } = held
        Object.assign(remote, { count, charge, aimed: stick, at: performance.now() })
        Object.assign(remote.intent, move, { trackPuck: track, shootHeld: charge > 0 })
      } else {
        const frame = readFrame(data, roster.length)
        if (frame) online?.line.add(frame, performance.now() / 1000)
      }
    }
    // nobody can play in the club of the other
    if (host) startOnline([club, rival === club ? (club + 1) % clubs.length : rival])
  }, invite, params.has('nostun') ? [] : undefined)
  document.querySelector('#menu [data-action=online]')!.addEventListener('click', () => findFriend())
  const invited = () => {
    const invite = takeInvite()
    if (invite && !document.querySelector('#menu.hidden')) findFriend(invite)
  }
  window.addEventListener('hashchange', invited) // the link was opened in a page that already runs
  invited()

  function startOnline(pair: [number, number]) {
    const r = menu.result('online')
    menu.hide()
    begin(r, pair, setup.rules.value)
  }
  function leaveOnline() {
    const was = online
    online = null
    me = 0
    document.body.classList.remove('guest')
    if (was) {
      was.link.onClose = undefined
      was.link.close()
    }
  }
  window.addEventListener('pagehide', () => online?.link.close())
  function askRematch() {
    if (!online) return
    online.rematch[me] = true
    online.link.send({ type: 'rematch' })
    online.waiting = notice('REMATCH', 'Waiting for the other player…', 'LEAVE', () => pauseMenu.onExit?.())
    agreeRematch()
  }
  function agreeRematch() {
    if (online?.host && online.rematch.every(Boolean)) restart()
  }
  // the host tells the guest what is played, also at every restart
  function announce(period?: number) {
    if (!online?.host) return
    online.link.send({ type: 'start', clubs: sides.map(s => clubs.indexOf(s)), rules: setup.rules.value, period: period ?? match.options.periodSeconds })
  }
  function receive(m: Record<string, unknown>) {
    if (!online) return
    const { host, link } = online
    if (m.type === 'pause') {
      if (match.phase === 'game_over') return
      // nobody plays on while the other one is looking at another tab
      if (m.on !== true && document.hidden) askPause(true)
      else if (!(paused && m.on === true)) setPaused(m.on === true)
    } else if (m.type === 'rematch') {
      online.rematch[1 - me] = true
      agreeRematch()
    } else if (host) {
      const deed = m.type === 'deed' ? readDeed(m) : null
      if (deed && remote.deeds.length < 20) remote.deeds.push(deed)
    } else if (m.type === 'start') {
      const pair = m.clubs as [number, number]
      const period = Number(m.period)
      if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(isClub) || !(period >= 10 && period <= 1200)) {
        link.close()
        return link.onClose?.()
      }
      document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(d => { d.close(); d.remove() })
      menu.hide()
      document.body.classList.add('guest')
      begin({ ...menu.result('online'), periodSeconds: period }, pair, m.rules === 'Arcade' ? 'Arcade' : 'Standard')
      controlled = teamSkaters[1][0]!
    } else if (m.type === 'stats') readStats(m, match, roster)
    else if (m.type === 'event') {
      const event = readEvent(m, roster)
      if (event) online.line.happen(event)
    }
  }
  // what happened since the last picture, on the host
  const outbox: ReturnType<typeof writeEvent>[] = []
  let sentAt = 0
  let statsAt = 0
  function sendPicture(time: number) {
    if (!online?.host) return
    if (match.phase === 'game_over' && outbox.length || time - statsAt > 1) {
      statsAt = time
      online.link.send(writeStats(match, roster))
    }
    for (const event of outbox.splice(0)) online.link.send({ ...event, time })
    if (time - sentAt < 1 / 65) return
    sentAt = time
    online.link.sendState(writeFrame(session, roster, time, { hostControl: controlled, guestControl: controlled2 }))
  }
  // the guest's side of it
  const handlers = new Map<EventName, (...args: never[]) => void>()
  function showPicture(dt: number, now: number) {
    if (!online || online.host || paused) return
    const view = online.line.at(now)
    if (!view) return
    session.elapsed += dt
    for (const event of view.events) {
      const [phase, period, home, away] = event.state
      match.phase = PHASES[phase]!
      match.period = period
      match.score[0] = home
      match.score[1] = away
      if (event.shot) world.lastShot = event.shot
      if (event.save) world.lastSave = event.save
      if (event.name === 'match') match.scorer = (event.args[0] as { scorer?: SkaterBody }).scorer ?? null
      handlers.get(event.name)?.(...event.args as never[])
      if (paused) return // the final screen
    }
    const nets = goalieBrains.map(k => k.enabled)
    const steered = showFrame(session, roster, view.a, view.b, view.t)
    controlled = steered.guestControl
    controlled2 = steered.hostControl
    if (match.phase === 'play' && !match.shootout) goalieBrains.forEach((k, i) => {
      if (k.enabled !== nets[i]) showBanner(k.enabled ? 'GOALIE RETURNS' : 'GOALIE PULLED', 1.6)
    })
    if (match.phase === 'play' || match.phase === 'goal') recorder.record(dt, world)
  }
  // every hook of the match runs here and, for a guest, over there as well
  function relay<T extends object, K extends keyof T>(from: T, key: K, name: EventName) {
    const run = from[key] as (...args: unknown[]) => void
    handlers.set(name, run as never)
    from[key] = ((...args: unknown[]) => {
      if (online?.host) outbox.push(writeEvent(name, args, 0, session, roster))
      run(...args)
    }) as T[K]
  }

  menu.onStart = r => begin(r, [setup.home.selectedIndex, setup.away.selectedIndex], setup.rules.value)
  function begin(r: MenuResult, pair: [number, number], rules: string, part: Competition | null = null) {
    competition = part
    match.arcade = rules === 'Arcade'
    for (const team of [0,1] as const) {
      const club = sides[team] = clubs[pair[team]]!
      const def = TEAMS[team]
      for (const [body, visual] of visuals) {
        if (world.teamOf.get(body) === team) visual.setClub(club.name, club, nameOf(body))
      }
      def.name = club.name
      Object.assign(def.colors, {jersey:club.jersey,pants:club.pants,accent:club.accent})
      ;(team ? sbB : sbA).style.color = '#' + club.accent.toString(16).padStart(6,'0')
    }
    crowd.refreshClubs()
    benches.refreshClubs()
    session.layout = 0
    mode = r.mode
    scheme = r.controls
    classic.clearQueued()
    world.intents.set(controlled, activeInput().intent)
    session.setDifficulty(DIFFICULTIES[r.difficulty]!)
    session.setStyles(sides[0].style, sides[1].style)
    voice.active = true
    pauseMenu.setSelected('difficulty', r.difficulty)
    pauseMenu.setSelected('controls', r.controls)
    restart(r.periodSeconds)
    sound.resume()
    if (preferences.intro && !preferences.reduced && !manualClock && !orbit && mode !== 'practice' && mode !== 'shootout' && mode !== 'online') startShow('intro')
  }

  // pause menu (Escape) + pull goalie (F9 = your net, F10 = P2's net in 2P)
  let paused = false
  const pauseMenu = new PauseMenu()
  document.getElementById('restart')!.onclick = () => confirmChange('RESTART',()=>restart())
  pauseMenu.setSelected('camera', follow.mode)
  pauseMenu.setDistance(follow.distance[follow.mode])
  function resetInput() {
    input.reset()
    classic.reset()
    pad.reset()
    padQueue.clear()
    padQueue2.clear()
    queued.clear()
  }
  window.addEventListener('blur', resetInput)
  window.addEventListener('gamepaddisconnected', event => {
    if (pad.disconnect(event.gamepad.index)) padQueue.clear()
  })
  const setPaused = (p: boolean) => {
    resetInput()
    paused = session.paused = p
    if (p) voice.hush()
    if (p) pauseMenu.show()
    else pauseMenu.hide()
  }
  // a pause by hand stops the match for both people
  const askPause = (p: boolean) => {
    setPaused(p)
    online?.link.send({ type: 'pause', on: p })
  }
  pauseMenu.onResume = () => askPause(false)
  pauseMenu.onCamera = (v) => {
    follow.mode = v
    localStorage.setItem('hockey.camera', v)
    pauseMenu.setDistance(follow.distance[v])
    aimCamera(4)
  }
  // the paused picture behind the menu shows the change at once
  pauseMenu.onDistance = (v) => {
    follow.distance[follow.mode] = v
    localStorage.setItem('hockey.cameraDistance', JSON.stringify(follow.distance))
    aimCamera(4)
  }
  pauseMenu.onDifficulty = (v) => {
    session.setDifficulty(DIFFICULTIES[v]!)
  }
  pauseMenu.onControls = (v) => {
    resetInput()
    scheme = v
    world.intents.set(controlled, activeInput().intent)
  }
  pauseMenu.onExit = () => {
    leaveOnline()
    setPaused(false)
    mode = 'demo'
    competition = null
    voice.active = false
    restart()
    menu.show()
  }
  window.addEventListener('keydown', (e) => {
    if (!document.querySelector('#menu.hidden') || match.phase === 'game_over' || document.querySelector('dialog[open]')) return
    const code = e.code==='Escape' ? e.code : command(e.code)
    if (session.drill && !paused && !e.repeat && (code === 'KeyN' || code === 'KeyT')) {
      if (code === 'KeyN') session.layout = (session.layout+1)%slotLayouts.length
      restart()
      return
    }
    if (code === 'KeyF' && !paused && !e.repeat && mode !== 'demo') deed({ do: 'draw', side: Math.sign(activeInput().intent.moveZ) as -1 | 0 | 1 })
    if (code === 'KeyR' && !match.shootout && !session.drill && !paused && mode !== 'demo' && !e.repeat && world.possession.owner !== controlled) deed({ do: 'switch' })
    if (code === 'Escape' && !e.repeat) askPause(!paused)
    const pull = code === 'F9' ? 0 : code === 'F10' && mode === '2p' ? 1 : -1
    if (!e.repeat && pull !== -1 && !match.shootout && !match.isOvertime() && mode !== 'demo' && !session.drill && !paused) {
      e.preventDefault()
      if (pull) pullGoalie(1)
      else deed({ do: 'pull' })
    }
  })
  function pullGoalie(team: 0 | 1) {
    const brain = goalieBrains[team]
    session.pull(team,brain.enabled)
    showBanner(brain.enabled ? 'GOALIE RETURNS' : 'GOALIE PULLED', 1.6)
    if (!brain.enabled) voice.say('pulled', facts(team))
  }

  const engine = new Engine()

  // ---- goal replays: picture only, the match waits
  const replayTag = document.getElementById('replay-tag')!
  const replayNote = document.getElementById('replay-note')!

  // ---- scenes before the match and after a final: picture only as well
  let afterShow: (() => void) | undefined
  // the red goal lamps double as a warm front light for the champions
  const placeLamps = (stage: boolean) => {
    for (const [side, light] of goalLights) {
      light.color.setHex(stage ? 0xffe9c8 : 0xff2222)
      light.intensity = stage ? 34 : 0
      if (stage) light.position.set(side * 3.4, 3.2, 4.2)
      else light.position.set(side * (GOAL.lineX + 1.5), 1.5, 0)
    }
  }
  function startShow(scene: ShowScene, then?: () => void) {
    afterShow = then
    show.start(scene, camera, [match.defendsOf(0), match.defendsOf(1)], match.score[1] > match.score[0] ? 1 : 0)
    if (scene === 'trophy') {
      paused = session.paused = false
      trophy.start()
      placeLamps(true)
      lightShow.start('trophy', [0xffc23a, 0xffffff], TROPHY_SECONDS + 2)
      sound.goalHorn()
      voice.say('trophy', facts(show.club!))
      crowd.setExcitement(1, show.club!)
    } else {
      voice.say('welcome', facts(0))
      crowd.setExcitement(0.5)
      sound.crowdSwell(0.4, 9)
    }
    crowd.setFlashes(0.7)
    replayNote.textContent = 'Press any key to skip'
    replayTag.hidden = false
    replayTag.querySelector('b')!.textContent = scene === 'trophy' ? 'CHAMPIONS' : 'TONIGHT'
    document.body.classList.add('scene')
    banner.classList.remove('show')
    bannerUntil = 0
  }
  function endShow() {
    if (!show.active) return
    show.stop(camera)
    trophy.stop()
    placeLamps(false)
    lightShow.stop()
    lineups.show(null)
    document.body.classList.remove('scene')
    replayTag.hidden = true
    crowd.setExcitement(0)
    crowd.setFlashes(0)
    follow.update(4, controlled.pos, world.puck.pos, match.defendsOf(0))
    resetInput()
    const then = afterShow
    afterShow = undefined
    then?.()
  }
  let announced: Club | null = null
  function showScene(dt: number) {
    if (!show.update(dt, camera)) return endShow()
    replayClock += dt
    const club = show.club === null ? null : sides[show.club]
    if (club !== announced || lineups.hidden !== (show.scene === 'trophy' || !club)) {
      announced = club
      lineups.show(show.scene === 'trophy' ? null : club, show.club ? 'AWAY' : 'HOME')
    }
    if (show.scene === 'intro') {
      if (show.club !== null && !lightShow.running) lightShow.start('intro', beams(show.club), INTRO_SECONDS)
      if (show.club !== null) lightShow.start('intro', beams(show.club), 1)
      else lightShow.stop()
      lightShow.aim(show.focus.x, show.focus.z)
    }
    cast.forEach((visual, i) => {
      visual.group.visible = i < visuals.size && show.onIce(i)
      if (!visual.group.visible) return
      visual.charge = 0
      visual.celebrating = show.scene === 'trophy' && i % 7 !== 5
      visual.setDistance(visual.group.position.distanceTo(camera.position) / playerDetail)
      visual.sync(show.stand[i]!, 1, dt, show.focus)
    })
    puckMesh.position.set(0, PUCK.height / 2, 0)
    puckMesh.visible = show.scene === 'intro'
    for (const ring of [locator, controlRing, aimRing, targetRing]) ring.visible = false
    trophy.update(dt)
    iceEffects.update(dt, show.stand.filter((_, i) => show.onIce(i)))
  }

  // the best goals of the match, one after the other
  let reel: { clips: typeof goals, at: number, done: () => void } | null = null
  function playReel(clips: typeof goals, done: () => void) {
    lightShow.reset()
    reel = { clips, at: -1, done }
    nextClip()
  }
  function nextClip() {
    const list = reel!
    director.stop(camera)
    const goal = list.clips[++list.at]
    if (goal && director.start(goal.side, camera, goal.clip!)) {
      goalBy = goal.team
      replayNote.textContent = `Best goals ${list.at + 1} of ${list.clips.length} · ${goal.name} · any key: next`
      replayTag.hidden = false
      return
    }
    reel = null
    replayTag.hidden = true
    for (const light of goalLights.values()) light.intensity = 0
    follow.update(4, puckMesh.position.copy(world.puck.pos), world.puck.pos, match.defendsOf(0))
    list.done()
  }

  function startReplay() {
    replayed = true
    const goal = goals.at(-1)
    if (goal && !match.shootout) goal.clip ??= recorder.keep()
    if (!preferences.replays || orbit || online || session.drill || !document.querySelector('#menu.hidden')) return
    if (!director.start(match.attackDirOf(goalBy), camera, recorder)) return
    replayTag.querySelector('b')!.textContent = 'REPLAY'
    replayNote.textContent = 'Press any key to skip'
    replayTag.hidden = false
    banner.classList.remove('show')
    bannerUntil = 0
  }
  function endReplay() {
    if (!director.active) return
    if (reel) return nextClip()
    director.stop(camera)
    replayTag.hidden = true
    for (const light of goalLights.values()) light.intensity = 0
    follow.update(4, puckMesh.position.copy(world.puck.pos), world.puck.pos, match.defendsOf(0))
    resetInput()
  }
  // any key, click or pad button skips; the same press must not reach the game
  const skip = (event: Event) => {
    // keys still held from play repeat, and late presses were meant for the game
    if (!(director.active || show.active) || (event instanceof KeyboardEvent && event.repeat)) return
    event.stopImmediatePropagation()
    event.preventDefault()
    skipScene()
  }
  window.addEventListener('keydown', skip, true)
  window.addEventListener('pointerdown', skip, true)
  function skipScene() {
    if (show.active) { if (show.shown > 0.5) endShow() }
    else if (director.shown > 0.5) endReplay()
  }
  let padHeld = true
  function skipByPad() {
    const pressed = !!readPad()?.buttons.some(b => b.pressed)
    if (pressed && !padHeld && (director.active || show.active)) skipScene()
    padHeld = pressed
  }
  function showReplay(dt: number) {
    if (!director.update(dt, camera, (i, play) => play(cast[i]?.anim))) return endReplay()
    replayClock += dt * director.speed
    const { recorder } = director
    const net = reel ? reel.clips[reel.at]!.side : match.attackDirOf(goalBy)
    for (const [side, light] of goalLights) light.intensity = side === net && recorder.time >= 0 ? 60 : 0
    const step = dt * director.speed
    cast.forEach((visual, i) => {
      visual.group.visible = recorder.onIce(i) && (i < visuals.size || graphics.officials === 'On')
      if (!visual.group.visible) return
      visual.charge = 0
      visual.celebrating = false
      visual.setDistance(visual.group.position.distanceTo(camera.position) / playerDetail)
      visual.sync(recorder.stand[i]!, 1, step, recorder.puck, recorder.owner === i)
    })
    puckMesh.position.copy(recorder.puck)
    for (const ring of [locator, controlRing, aimRing, targetRing]) ring.visible = false
    response.update(step)
    iceEffects.update(step, [])
  }

  // ---- P1 aim resolution: mouse scheme aims at the cursor, classic scheme
  // auto-aims (open goal corner for shots, most-open teammate for passes)
  const shotAim = () => {
    if (scheme === 'classic') return autoShotTarget(controlled, match.attackDirOf(me),
      world.blockers.has(goalies[1 - me]!) ? goalies[1 - me]! : undefined,world.puck.pos)
    const i = input.intent
    return { x: i.aimX, z: i.aimZ }
  }
  const eligibleMates = () => session.drill ? teamSkaters[me].filter(b => world.skaters.includes(b)) : teamSkaters[me]
  const passAim = () => {
    if (scheme === 'classic') {
      const best =
        pickOpenMate(controlled, eligibleMates(), teamSkaters[1 - me]!, match.attackDirOf(me), 0) ??
        pickOpenMate(controlled, eligibleMates(), [], match.attackDirOf(me), 0)
      return best ? leadPoint(best) : autoShotTarget(controlled, match.attackDirOf(me))
    }
    const i = input.intent
    return { x: i.aimX, z: i.aimZ }
  }

  // Pick the teammate a human pass should go to. Classic auto-selects the
  // most open mate; mouse snaps to the teammate best matching the cursor
  // direction (within a generous cone) so passes land on sticks.
  const passReceiver = (): SkaterBody | null => {
    if (scheme === 'classic') {
      return (
        pickOpenMate(controlled, eligibleMates(), teamSkaters[1 - me]!, match.attackDirOf(me), 0) ??
        pickOpenMate(controlled, eligibleMates(), [], match.attackDirOf(me), 0)
      )
    }
    const i = input.intent
    return coneReceiver(controlled, eligibleMates(), i.aimX, i.aimZ)
  }

  // teammate best matching the aim direction, within a ~35° cone
  const coneReceiver = (
    from: SkaterBody,
    mates: SkaterBody[],
    aimX: number,
    aimZ: number,
  ): SkaterBody | null => {
    const dirX = aimX - from.pos.x
    const dirZ = aimZ - from.pos.z
    const dirLen = Math.hypot(dirX, dirZ)
    if (dirLen < 0.5) return null
    let best: SkaterBody | null = null
    let bestScore = -Infinity
    for (const m of mates) {
      if (m === from) continue
      const mx = m.pos.x - from.pos.x
      const mz = m.pos.z - from.pos.z
      const mLen = Math.hypot(mx, mz)
      if (mLen < 1.5) continue
      const cos = (mx * dirX + mz * dirZ) / (mLen * dirLen)
      if (cos < 0.82) continue
      // prefer alignment, slightly prefer mates near the aim point
      const aimDist = Math.hypot(m.pos.x - aimX, m.pos.z - aimZ)
      const score = cos * 10 - aimDist * 0.15
      if (score > bestScore) {
        bestScore = score
        best = m
      }
    }
    return best
  }

  const swapControlled = (next: SkaterBody) => {
    if (next === controlled || guest()) return // the host chooses the guest's player
    if (world.intents.has(controlled)) world.intents.set(controlled, emptyIntent())
    world.intents.set(next, activeInput().intent)
    controlled = next
  }

  // P1 input + action triggers — called from the render loop AND the
  // headless advance() hook so key-driven actions work in both
  // keyboard movement is screen-space; rotate into world space when the
  // camera view is rotated (vertical NHL cam). Mouse aim needs no remap —
  // it raycasts through the camera.
  const p1ViewYaw = () => (orbit ? 0 : follow.viewYaw(match.defendsOf(me)))
  function releaseInput(body: SkaterBody, team: 0|1, x:number, z:number, charge:number, buffer = queued, style = world.intents.get(body)?.shotStyle) {
    if (world.passTarget && teamSkaters[team].includes(world.passTarget)) {
      buffer.arm(world.passTarget,x,z)
      return
    }
    const kind = style ?? chargedKind(charge)
    world.prepare(body,kind,x,z,charge,setup.assist.checked,kind==='slap'?charge*FULL_CHARGE_SECONDS:0)
  }

  // One action of a person: done here, or sent to the host by a guest.
  function deed(d: Deed, buffer = queued) {
    if (guest()) online!.link.send({ type: 'deed', ...d })
    else perform(0, controlled, d, buffer)
  }
  function perform(team: 0 | 1, body: SkaterBody, d: Deed, buffer = queued) {
    switch (d.do) {
      case 'release': return releaseInput(body, team, d.x, d.z, d.charge, buffer, d.style)
      case 'pass': {
        const mate = roster[d.to]
        // no teammate that way: dump the puck to that point
        if (mate && mate !== body && teamSkaters[team].includes(mate)) world.passTo(body, mate, d.style)
        else world.pass(body, d.x, d.z)
        return
      }
      case 'poke': return void world.pokeCheck(body)
      case 'check': return void world.bodyCheck(body)
      case 'deke': return void (d.side && world.deke(body, d.side))
      case 'draw': return void match.attemptDraw(team, d.side)
      case 'pull': return pullGoalie(team)
      case 'switch': if (!team) swapControlled(switcher.requestSwitch(world))
    }
  }

  // whether player one last used the controller, for aiming and hints
  let padInUse = false
  for (const type of ['mousemove', 'keydown', 'pointerdown']) window.addEventListener(type, () => { padInUse = false })

  const updateP1 = (dt: number) => {
    if (mode === 'demo') return
    classic.hasPuck = world.possession.owner === controlled || !!(world.passTarget && teamSkaters[me].includes(world.passTarget))
    const active = activeInput()
    active.update(dt)
    rotateMove(active.intent, p1ViewYaw())

    if (match.shootout && match.phase==='play') {
      if (match.shootout.team!==me) {
        active.consumeCharge()
        pad.cancelShot()
        return
      }
      swapControlled(teamSkaters[me][0]!)
    } else if (session.drill) {
      const owner = world.possession.owner
      if (owner && teamSkaters[me].includes(owner)) swapControlled(owner)
    } else swapControlled(switcher.update(world, dt, !!(active.intent.moveX || active.intent.moveZ || (mode !== '2p' && (pad.intent.moveX || pad.intent.moveZ)))))
    if (!match.shootout && !session.drill && scheme === 'classic' && classic.switchRequested) {
      deed({ do: 'switch' })
    }

    const i = active.intent
    // with one player the controller works beside keyboard and mouse
    if (mode !== '2p') {
      pad.viewYaw = p1ViewYaw()
      pad.update(dt, controlled, world.possession.owner === controlled ? world.puck.pos : undefined)
      if (pad.deviceChanged) padQueue.clear()
      if (match.phase !== 'play') pad.cancelShot()
      if (pad.connected) {
        const stick = pad.intent
        if (stick.moveX || stick.moveZ || stick.shootHeld || stick.passPressed || stick.trackPuck) padInUse = true
        if (pad.switchRequested && !match.shootout && !session.drill && world.possession.owner !== controlled) deed({ do: 'switch' })
        if (stick.passPressed && match.phase === 'faceoff') deed({ do: 'draw', side: Math.sign(stick.moveZ) as -1 | 0 | 1 })
        i.trackPuck ||= stick.trackPuck
        i.pokePressed ||= stick.pokePressed
        i.checkPressed ||= stick.checkPressed
        i.dekeDir ||= stick.dekeDir
        if (stick.moveX || stick.moveZ) {
          i.moveX = stick.moveX
          i.moveZ = stick.moveZ
          i.sprint = stick.sprint
        }
        if (pad.released) {
          const charge = pad.consumeCharge()
          deed({ do: 'release', x: stick.aimX, z: stick.aimZ, charge, style: stick.shotStyle }, padQueue)
        }
        if (stick.passPressed && !match.shootout) {
          const mate = coneReceiver(controlled, eligibleMates(), stick.aimX, stick.aimZ)
          deed({ do: 'pass', x: stick.aimX, z: stick.aimZ, to: mate ? roster.indexOf(mate) : -1, style: stick.passStyle ?? 'direct' })
        }
      }
    }
    i.facing = i.trackPuck ? Math.atan2(world.puck.pos.z - controlled.pos.z, world.puck.pos.x - controlled.pos.x) : undefined
    const aim = padInUse ? pad.intent : i
    i.stickAim = (padInUse || scheme === 'mouse') && i.trackPuck
      ? Math.atan2(aim.aimZ - controlled.pos.z, aim.aimX - controlled.pos.x) : undefined
    if (match.phase !== 'play') {
      active.consumeCharge()
      return
    }

    if (active.released) {
      const charge = active.consumeCharge()
      const t = shotAim()
      deed({ do: 'release', x: t.x, z: t.z, charge, style: i.shotStyle })
    }

    if (i.passPressed && !match.shootout) {
      const receiver = passReceiver()
      const t = receiver ? leadPoint(receiver) : passAim()
      deed({ do: 'pass', x: t.x, z: t.z, to: receiver ? roster.indexOf(receiver) : -1, style: i.passStyle ?? 'direct' })
    }
    if (i.wristShotPressed) {
      const t = shotAim()
      deed({ do: 'release', x: t.x, z: t.z, charge: 0, style: i.shotStyle })
    }
    if (i.pokePressed) deed({ do: 'poke' })
    if (i.checkPressed) deed({ do: 'check' })
    if (i.dekeDir !== 0) deed({ do: 'deke', side: i.dekeDir })
  }

  session.onButterfly = g => act(g,anim=>anim.playButterfly())
  session.afterPhysics = (stepDt, playing) => {
    queued.step(stepDt,world,playing)
    padQueue.step(stepDt,world,playing)
    padQueue2.step(stepDt,world,playing)
  }

  let held = 0 // counts the guest's control messages
  function stepSim(dt: number) {
    if (paused || director.active || show.active) return
    if (guest()) {
      updateP1(dt)
      if (++held % 2) return
      const i = activeInput().intent
      const aim = padInUse ? pad.intent : i
      online!.link.sendState(writeHeld({ moveX: i.moveX, moveZ: i.moveZ, aimX: aim.aimX, aimZ: aim.aimZ, sprint: i.sprint,
        track: !!i.trackPuck, stick: i.stickAim !== undefined, charge: Math.max(activeInput().shootCharge, pad.shootCharge) }, held))
      return
    }
    if (!teamSkaters[0].includes(controlled)) swapControlled(switcher.reset())
    if (!teamSkaters[1].includes(controlled2)) {
      if (world.intents.has(controlled2)) world.intents.set(controlled2,emptyIntent())
      controlled2 = switcher2.reset()
      if (twoPeople()) world.intents.set(controlled2,mode === '2p' ? pad.intent : remote.intent)
    }
    updateP1(dt)
    updateP2(dt)
    updateRemote(dt)
    session.step(dt, mode === 'demo' ? null : controlled, twoPeople() ? controlled2 : null)
    if (match.phase === 'play' || match.phase === 'goal') recorder.record(dt, world)
  }

  const puckShown = new Vector3()
  let lastOwner: SkaterBody | null = null
  let frames = 0
  let fpsTime = 0
  let lastTime = performance.now()
  const { backend } = status

  const framesParam = params.get('frames')
  const stopAfter = framesParam ? parseInt(framesParam, 10) : Infinity
  let frameCount = 0

  function updateP2(dt: number) {
    // player 2 (gamepad) drives team 1 in 2P mode
    if (mode === '2p' && !paused) {
      pad.viewYaw = p1ViewYaw()
      pad.update(dt, controlled2, world.possession.owner === controlled2 ? world.puck.pos : undefined)
      if (pad.deviceChanged) padQueue.clear()
      if (match.phase !== 'play') pad.cancelShot()
      if (match.shootout && (match.phase!=='play' || match.shootout.team!==1)) {
        pad.cancelShot()
        return
      }
      const next2 = match.shootout ? teamSkaters[1][0]! : pad.switchRequested && world.possession.owner !== controlled2
        ? switcher2.requestSwitch(world) : switcher2.update(world, dt, !!(pad.intent.moveX || pad.intent.moveZ))
      if (next2 !== controlled2) {
        world.intents.set(controlled2, emptyIntent())
        world.intents.set(next2, pad.intent)
        controlled2 = next2
      }
      pad.intent.facing = pad.intent.trackPuck
        ? Math.atan2(world.puck.pos.z - controlled2.pos.z, world.puck.pos.x - controlled2.pos.x) : undefined
      if (match.phase === 'play') {
        if (pad.intent.pokePressed) world.pokeCheck(controlled2)
        if (pad.intent.checkPressed) world.bodyCheck(controlled2)
        if (pad.intent.dekeDir) world.deke(controlled2,pad.intent.dekeDir)
      }
      if (pad.released) {
        const charge = pad.consumeCharge()
        releaseInput(controlled2,1,pad.intent.aimX,pad.intent.aimZ,charge,padQueue)
      }
      if (pad.intent.passPressed && match.phase === 'faceoff') match.attemptDraw(1,pad.intent.moveZ)
      if (!match.shootout && pad.intent.passPressed && match.phase === 'play') {
        const rec2 = coneReceiver(controlled2, teamSkaters[1], pad.intent.aimX, pad.intent.aimZ)
        if (rec2) world.passTo(controlled2, rec2, pad.intent.passStyle)
        else world.pass(controlled2, pad.intent.aimX, pad.intent.aimZ)
      }
    }

  }

  // the other person online drives team 1
  function updateRemote(dt: number) {
    if (!online?.host) return
    const deeds = remote.deeds.splice(0)
    const i = remote.intent
    // nothing heard for a while: stop instead of skating on
    if (performance.now() - remote.at > 700) i.moveX = i.moveZ = remote.charge = 0
    if (match.shootout && (match.phase !== 'play' || match.shootout.team !== 1)) return
    const next = match.shootout ? teamSkaters[1][0]! : deeds.some(d => d.do === 'switch') && world.possession.owner !== controlled2
      ? switcher2.requestSwitch(world) : switcher2.update(world, dt, !!(i.moveX || i.moveZ))
    if (next !== controlled2) {
      world.intents.set(controlled2, emptyIntent())
      world.intents.set(next, i)
      controlled2 = next
    }
    i.facing = i.trackPuck ? Math.atan2(world.puck.pos.z - controlled2.pos.z, world.puck.pos.x - controlled2.pos.x) : undefined
    i.stickAim = i.trackPuck && remote.aimed ? Math.atan2(i.aimZ - controlled2.pos.z, i.aimX - controlled2.pos.x) : undefined
    for (const d of deeds) {
      if (d.do === 'draw' ? match.phase === 'faceoff' : d.do === 'pull' ? !match.shootout && !match.isOvertime() : match.phase === 'play' && !(match.shootout && d.do === 'pass'))
        perform(1, controlled2, d, padQueue2)
    }
  }

  function visibilityChanged() {
    if (document.hidden && online && !paused) askPause(true)
    lastTime = performance.now()
    engine.setHidden(document.hidden)
  }
  document.addEventListener('visibilitychange', visibilityChanged)
  visibilityChanged()

  function updateScoreboard() {
    // scoreboard
    const m = Math.floor(match.clock / 60)
    const s = Math.floor(match.clock % 60)
    sbClock.textContent = session.drill ? drills[session.drill] : `${m}:${s.toString().padStart(2, '0')}`
    sbA.textContent = `${TEAMS[0].name.slice(0,3)} ${match.score[0]}`
    sbB.textContent = `${match.score[1]} ${TEAMS[1].name.slice(0,3)}`
    const owner = world.possession.owner
    const club = owner ? world.teamOf.get(owner) : undefined
    const possession = club === undefined ? 'LOOSE' : TEAMS[club].name.slice(0,3)+' PUCK'
    const power = Math.max(activeInput().shootCharge,pad.shootCharge)
    const {Shots,Saves,Completed,Passes} = match.ledger.totals
    const pulled = goalieBrains.map((brain,t)=>brain.enabled ? '' : ' · '+TEAMS[t]!.name.slice(0,3)+' EMPTY').join('')
    const status = power ? 'POWER '+Math.round(100*power)+'%' : world.passTarget ? 'PASS' : possession
    // special teams take the place of the passing numbers
    const up = match.advantage()
    const short = match.penalties.length ? Math.ceil(Math.min(...match.penalties.filter(p => up === null || p.team !== up).map(p => p.remaining))) : 0
    const left = `${Math.floor(short / 60)}:${(short % 60).toString().padStart(2, '0')}`
    const special = match.delayed ? `${TEAMS[match.delayed.team].name} DELAYED PENALTY` : !short ? '' : up === null ? `4 ON 4 ${left}` : `${TEAMS[up].name} POWER PLAY ${left}`
    sbLive.classList.toggle('power', !!special)
    const live = special ? `${special} · SHOTS ${Shots.join('–')}` : `${status}${pulled} · SHOTS ${Shots.join('–')} · SV ${Saves.join('–')} · PASS ${Completed[0]}/${Passes[0]} ${Completed[1]}/${Passes[1]}`
    if (sbLive.textContent !== live) sbLive.textContent = live
    targetRing.visible = !!world.passTarget
    if (world.passTarget) targetRing.position.set(world.passTarget.pos.x,0.021,world.passTarget.pos.z)
    const contest = match.shootout
    sbPeriod.textContent = contest ? `SO ${contest.goals.join('–')} · ${TEAMS[contest.team].name}` : session.drill ? `#${session.layout+1} · T reset · N next` : match.delayedOffside !== null ? 'TAG UP' : match.phase === 'faceoff' && mode !== 'demo' ? padInUse ? 'DRAW · LB' : 'DRAW · F' :
      match.isOvertime() ? 'OT' : `P${match.period}`
    scoreboard.update({
      names: [TEAMS[0].name, TEAMS[1].name], colors: [TEAMS[0].colors.jersey, TEAMS[1].colors.jersey],
      score: [match.score[0], match.score[1]], shots: [Shots[0]!, Shots[1]!],
      clock: `${m}:${s.toString().padStart(2, '0')}`,
      period: contest ? 'SHOOTOUT' : session.drill ? 'TRAINING' : up !== null ? `POWER PLAY ${left}` : match.isOvertime() ? 'OVERTIME' : `PERIOD ${match.period}`,
      goal: session.elapsed - goalAt < 2.6 ? goalBy : null,
    }, preferences.reduced ? 0 : session.elapsed)
  }

  // players, puck, officials, markers and camera of the running match
  function showPlay(alpha: number, dt: number) {
    // sticks aim at the interpolated puck that is actually drawn
    puckShown.copy(world.puck.prevPos).lerp(world.puck.pos, alpha)
    for (const [body, visual] of visuals) {
      const boxed = !world.skaters.includes(body) && session.boxed(body)
      visual.group.visible = boxed || world.skaters.includes(body)
      if (!visual.group.visible) continue
      visual.celebrating = match.phase === 'goal' && !!match.scorer && world.teamOf.get(body) === goalBy &&
        !world.blockers.has(body) && (body === match.scorer || session.elapsed - goalAt > 0.5)
      visual.charge = world.possession.owner !== body ? 0 :
        body === controlled && mode !== 'demo' ? Math.max(activeInput().shootCharge, pad.shootCharge) :
        body === controlled2 && mode === '2p' ? pad.shootCharge : body === controlled2 && online?.host ? remote.charge : 0
      visual.setDistance(visual.group.position.distanceTo(camera.position) / playerDetail)
      visual.sync(body, alpha, dt, puckShown, world.possession.owner === body)
      if (boxed) visual.group.position.y = 0.18 // floor of the penalty box
    }
    puckMesh.visible = true
    const tmp = puckMesh.position
    tmp.copy(world.puck.prevPos).lerp(world.puck.pos, alpha)
    locator.position.set(tmp.x,0.025,tmp.z)
    locator.visible = preferences.contrast || !world.possession.owner
    locator.material.color.setHex(preferences.contrast?0xff3d00:0x083855)
    locator.scale.setScalar(preferences.contrast?1.55:1)
    locator.material.opacity=preferences.contrast?1:0.62
    controlRing.visible = mode !== 'demo' && world.skaters.includes(controlled)
    controlRing.material.color.setHex(world.possession.owner === controlled ? 0x11d996 : 0x267ce5)
    const crew = graphics.officials === 'On' && !session.drill
    officials.update(dt, puckShown, world.skaters, match.phase.startsWith('faceoff'))
    officialVisuals.forEach((visual, i) => {
      visual.group.visible = crew
      if (!crew) return
      visual.setDistance(visual.group.position.distanceTo(camera.position) / playerDetail)
      visual.sync(officials.bodies[i]!, 1, dt, puckShown)
    })
    onIce.length = 0
    onIce.push(...world.skaters)
    if (crew && officialVisuals.length) onIce.push(...officials.bodies)
    if (!paused && !preferences.reduced) iceEffects.update(dt, onIce)
    const skating = !paused && mode !== 'demo' && match.phase==='play'
    sound.skate(skating && controlled.braking,skating ? controlled.vel.length() : 0)
    sound.ambience(!document.querySelector('#menu.hidden'),
      !paused && match.phase==='play' && Math.abs(puckMesh.position.x)>19 && Math.abs(puckMesh.position.z)<6)
    controlRing.position.set(controlled.pos.x, 0.012, controlled.pos.z)
    aimRing.visible = world.skaters.includes(controlled) && (padInUse || scheme === 'mouse') && mode !== 'demo'
    const aimed = padInUse ? pad.intent : input.intent
    aimRing.position.set(aimed.aimX, 0.01, aimed.aimZ)
    chargeFill.style.width = `${Math.round(Math.max(activeInput().shootCharge, mode === '2p' ? 0 : pad.shootCharge) * 100)}%`

    follow.reduced = preferences.reduced
    if (orbit) orbit.controls.update()
    else aimCamera(dt)
  }

  function aimCamera(dt: number) {
    if (director.active || show.active) return
    follow.update(dt, mode === 'demo' || !world.skaters.includes(controlled) ? puckMesh.position : visuals.get(controlled)!.group.position, puckMesh.position, match.defendsOf(me), world.puck.vel, world.passTarget?.pos)
  }

  // Shaders are built when something is first drawn, which would stall the match
  // whenever a new object comes into view. Draw all of it in one frame instead:
  // behind the loading screen with hidden parts too, later only what is off screen.
  const staged = new Set<Object3D>() // hidden until a show begins, so always included
  for (const group of [lightShow.group, trophy.group]) group.traverse(o => { staged.add(o) })
  function drawEverything(hidden: boolean): () => void {
    const changed: [Object3D, boolean, boolean][] = []
    scene.traverse(o => {
      const show = hidden || staged.has(o)
      if ((o as Light).isLight || (o.visible || !show) && !o.frustumCulled) return
      changed.push([o, o.visible, o.frustumCulled])
      if (show) o.visible = true
      o.frustumCulled = false
    })
    return () => {
      for (const [o, visible, culled] of changed) {
        o.visible = visible
        o.frustumCulled = culled
      }
    }
  }

  relay(world, 'onRelease', 'release')
  relay(world, 'onReceive', 'receive')
  relay(world, 'onPoke', 'poke')
  relay(world, 'onCheck', 'check')
  relay(world, 'onStumble', 'stumble')
  relay(world, 'onAction', 'action')
  relay(world.puck, 'onMesh', 'mesh')
  relay(world.puck, 'onPost', 'post')
  relay(world.puck, 'onBoardHit', 'board')
  relay(match, 'onEvent', 'match')
  relay(session, 'onButterfly', 'butterfly')
  renderer.setAnimationLoop(() => {
    if (document.hidden) return
    navigatePad()
    skipByPad()
    const now = performance.now()
    const elapsed = (now - lastTime) / 1000
    const dt = paused && !reel ? 0 : Math.min(elapsed, 0.05)
    lastTime = now
    const stepStart = trace ? performance.now() : 0
    const alpha = paused || manualClock ? 1 : engine.advance(elapsed, stepSim)
    // the picture belongs to the last full step, a little before now
    sendPicture((now - (paused || manualClock ? 0 : alpha * Engine.STEP * 1000)) / 1000)
    showPicture(dt, now / 1000)
    const cpuMs = trace ? performance.now()-stepStart : 0
    if (!director.active) response.update(dt)
    crowd.setTime(preferences.reduced?0:session.elapsed + replayClock)
    rink.setTime(session.elapsed + replayClock)
    lightShow.update(dt)
    if (lightShow.dim !== dimmed) house.dim(keyLight, dimmed = lightShow.dim)
    if (bannerUntil && session.elapsed >= bannerUntil) {
      banner.classList.remove('show')
      bannerUntil = 0
    }
    if (Number.isFinite(goalAt)) {
      const age = session.elapsed - goalAt
      if (age >= 2.2) for (const light of goalLights.values()) light.intensity = 0
      if (age >= 2.6) {
        crowd.setExcitement(age < 4.2 ? 0.45 : 0, goalBy)
        crowd.setFlashes(0)
      }
      if (age >= 4.2) goalAt = -Infinity
    }
    updateScoreboard()
    if (!replayed && match.phase === 'goal' && session.elapsed - goalAt >= 2.7) startReplay()
    if (director.active) showReplay(paused && !reel ? 0 : dt)
    else if (show.active) showScene(dt)
    else showPlay(alpha, dt)
    if (!paused && !show.active && !director.active && match.phase === 'play') {
      const owner = world.possession.owner
      if (owner && owner !== lastOwner && !world.blockers.has(owner)) voice.say('carry', facts(world.teamOf.get(owner)!, owner))
      if (owner) lastOwner = owner
    }

    if (!document.hidden && !paused && !manualClock) quality.frame(elapsed)
    if (drawn) iceEffects.render(renderer)
    const restore = fresh && !manualClock && stopAfter === Infinity && !speed?.quick ? drawEverything(!frameCount) : null
    fresh = false
    if (drawn) post.render()
    restore?.()
    gpuTimer.collect()
    speed?.frame(elapsed, gpuTimer.milliseconds, renderer.info.render.drawCalls, performance.now() - now, `${renderer.domElement.width}×${renderer.domElement.height}`)

    trace?.record(elapsed*1000,cpuMs,renderer.info.render.drawCalls,engine.droppedSeconds)
    frames++
    fpsTime += elapsed
    if (fpsTime >= 1) {
      const detail = graphics.display === 'Detailed' ? [gpuTimer.milliseconds ? `GPU ${gpuTimer.milliseconds.toFixed(1)} ms` : '',
        `${renderer.info.render.drawCalls} draws`, `${renderer.domElement.width}×${renderer.domElement.height}`, tier].filter(Boolean) : []
      badge.textContent = [backend, `${Math.round(frames / fpsTime)} fps`, ...detail].join(' · ')
      frames = 0
      fpsTime = 0
    }

    if (!frameCount) loading.classList.add('hidden')
    if (++frameCount >= stopAfter) {
      renderer.setAnimationLoop(null)
      badge.textContent = `${backend} · stopped @ ${frameCount}`
      console.log(`[game] render loop stopped after ${frameCount} frames`)
    }
  })

  onGraphicsLost(renderer, () => {
    renderer.setAnimationLoop(null)
    graphicsFailure('GRAPHICS STOPPED', `The ${backend} driver stopped responding. Reload to continue, or switch to WebGL2 if this repeats.`)
  })
  if (status.requested === 'WebGPU' && status.problem) showBanner('WEBGPU UNAVAILABLE', 4)

  // headless test hook
  interface GameTestApi {
    trace(): {backend:string,tier:string,samples:number[],overflow:boolean} | null
    resources(): {textures:number,geometries:number,actors:number}
    actors(): {sweater:boolean,visible:boolean}[]
    project(x: number,z: number): {x:number,z:number}
    statistics(): Record<string, number[]>
    // start or advance the goal replay without the frame clock
    replay(seconds?: number): { active: boolean, time: number }
    // start or advance a scene before or after the match
    show(scene?: ShowScene, seconds?: number): { active: boolean, shown: number, players: number }
    said(): string
    // the two steered players online, as places in the list of all players
    online(): { me: 0 | 1, mine: number, other: number, paused: boolean, delay: number } | null
    // let the show lights run without the frame clock
    lights(seconds: number): number
    foul(team: 0 | 1): void
    seed: number
    player(index?: number): { x: number; z: number; index: number }
    p1move(): { x: number; z: number }
    puck(): { x: number; z: number }
    hasPossession(): boolean
    shoot(x: number, z: number, charge: number): void
    advance(seconds: number): void
    match(): { phase: string; period: number; clock: number; score: [number, number] }
    goalie(team: 0 | 1): { x: number; z: number }
    spread(): number
    formation(): unknown
    puckDebug(): { nearest: number; speed: number; y: number; owned: boolean }
    passStats(): { attempts: number; completed: number; intercepted: number; missed: number }
  }
  ;(window as unknown as { __game: GameTestApi }).__game = {
    trace:()=>trace ? {backend,tier,...trace.drain()} : null,
    resources:()=>({textures:renderer.info.memory.textures,geometries:renderer.info.memory.geometries,actors:world.skaters.length}),
    actors:()=>world.skaters.map(b=>({sweater:!!visuals.get(b)?.dressed,visible:!!visuals.get(b)?.group.visible})),
    project: (x,z) => {
      camera.updateMatrixWorld()
      const p = new Vector3(x,0,z).project(camera)
      return { x: (1+p.x)*innerWidth/2, z: (1-p.y)*innerHeight/2 }
    },
    statistics: () => match.statistics(),
    replay: (seconds = 0) => {
      if (seconds && !director.active && !replayed) startReplay()
      for (let left = seconds; left > 0 && director.active; left -= 1 / 60) showReplay(1 / 60)
      return { active: director.active, time: director.recorder.time }
    },
    show: (scene, seconds = 0) => {
      if (scene && !show.active) startShow(scene)
      for (let left = seconds; left > 0 && show.active; left -= 1 / 60) {
        showScene(1 / 60)
        lightShow.update(1 / 60)
      }
      return { active: show.active, shown: show.shown, players: cast.filter(v => v.group.visible).length }
    },
    said: () => voice.last,
    online: () => online && { me, mine: roster.indexOf(controlled), other: roster.indexOf(controlled2), paused, delay: online.line.delay },
    lights: seconds => {
      for (let left = seconds; left > 0; left -= 1 / 60) lightShow.update(1 / 60)
      return lightShow.dim
    },
    foul: team => match.foul('TRIPPING', teamSkaters[team].at(-1)!),
    seed,
    player: (index = teamSkaters[me].indexOf(controlled)) => {
      const body = teamSkaters[me][index] ?? controlled // sent off
      return { x: body.pos.x, z: body.pos.z, index }
    },
    // post-rotation P1 move intent (camera-view input remap verification)
    p1move: () => ({ x: activeInput().intent.moveX, z: activeInput().intent.moveZ }),
    puck: () => ({ x: world.puck.pos.x, z: world.puck.pos.z }),
    hasPossession: () => world.possession.owner === controlled,
    shoot: (x, z, charge) => world.shoot(controlled, x, z, charge),
    advance: (seconds: number) => {
      endShow()
      endReplay()
      if (paused) return sendPicture(performance.now() / 1000) // pause menu freezes the sim, same as the RAF loop
      const stepDt = Engine.STEP
      const steps = Math.round(seconds / stepDt)
      for (let i = 0; i < steps; i++) {
        if (paused) break
        stepSim(stepDt)
      }
      sendPicture(performance.now() / 1000)
      showPicture(seconds, performance.now() / 1000)
      updateScoreboard()
    },
    match: () => ({
      phase: match.phase,
      period: match.period,
      clock: match.clock,
      score: [match.score[0], match.score[1]],
    }),
    goalie: (team: 0 | 1) => ({ x: goalies[team]!.pos.x, z: goalies[team]!.pos.z }),
    passStats: () => ({ ...world.passStats }),
    // pickup diagnostics: nearest skater distance, puck speed/height
    puckDebug: () => {
      let best = Infinity
      for (const s of world.skaters) {
        const d = Math.hypot(s.pos.x - world.puck.pos.x, s.pos.z - world.puck.pos.z)
        if (d < best) best = d
      }
      return {
        nearest: best,
        speed: Math.hypot(world.puck.vel.x, world.puck.vel.z),
        y: world.puck.pos.y,
        owned: world.possession.owner !== null,
      }
    },
    // formation snapshot for tactical soak metrics
    formation: () => {
      const owner = world.possession.owner
      const ownerTeam = owner ? (world.teamOf.get(owner) ?? null) : null
      return {
        possession: ownerTeam,
        puck: { x: world.puck.pos.x, z: world.puck.pos.z },
        attackDir: [match.attackDirOf(0), match.attackDirOf(1)],
        teams: ([0, 1] as const).map((t) =>
          teamSkaters[t].map((s, i) => ({
            role: match.roles[t][i]!,
            x: s.pos.x,
            z: s.pos.z,
          })),
        ),
      }
    },
    // mean pairwise skater distance — clump detector for AI soak tests
    spread: () => {
      let sum = 0
      let n = 0
      for (let i = 0; i < world.skaters.length; i++) {
        for (let j = i + 1; j < world.skaters.length; j++) {
          const a = world.skaters[i]!
          const b = world.skaters[j]!
          sum += Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z)
          n++
        }
      }
      return n ? sum / n : 0
    },
  }
}

start().catch((err) => {
  const loading = document.getElementById('loading')
  if (loading) loading.textContent = 'Failed to start'
  graphicsFailure('THE GAME COULD NOT START', err instanceof Error ? err.message : String(err))
  console.error(err)
})
