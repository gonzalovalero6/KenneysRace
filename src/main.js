import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createWorldSettings, createWorld, addBroadphaseLayer, addObjectLayer, enableCollision, registerAll, updateWorld, rigidBody, box, MotionType } from 'crashcat';
import { Vehicle, MAX_SPEED, HANDLING } from './Vehicle.js';
import { Camera } from './Camera.js';
import { Controls } from './Controls.js';
import { buildTrack } from './Track.js';
import { buildWallColliders, createSphereBody } from './Physics.js';
import { SmokeTrails } from './Particles.js';
import { DriftMarks } from './DriftMarks.js';
import { GameAudio } from './Audio.js';
import { Progress, ranking } from './Race.js';
import { Bot, LEVELS } from './Bot.js';
import { Minimap } from './Minimap.js';
import { Room, Trail, codeFromHash, newCode } from './Online.js';
import { Editor } from './Editor.js';
import { CHASSIS, COLORS, Garage, disposeCar } from './Cars.js';
import { COLS, ROWS, DEFAULT_TRACK, cellsFromPath, isValidTrack, menuPose, startPose, trackSvg, worldPath } from './Circuit.js';
import colormapUrl from '../assets/colormap.png';
import yellow from '../assets/vehicle-truck-yellow.glb';
import green from '../assets/vehicle-truck-green.glb';
import purple from '../assets/vehicle-truck-purple.glb';
import red from '../assets/vehicle-truck-red.glb';
import straight from '../assets/track-straight.glb';
import corner from '../assets/track-corner.glb';
import finish from '../assets/track-finish.glb';
import empty from '../assets/decoration-empty.glb';
import forest from '../assets/decoration-forest.glb';
import tents from '../assets/decoration-tents.glb';

const MAX_LAPS = 20;
const cleanLaps = ( v ) => Number.isInteger( v ) && v >= 1 && v <= MAX_LAPS ? v : 2;
const STEP = 1 / 120; // paso fijo: el tiempo es igual de justo en cualquier teléfono
const ZOOM = { menu: 2.1, garage: 2.7, lobby: 2.1, web: 2.1 };
const COUNTDOWN = 1.8;
const ONLINE_COUNTDOWN = 3.6; // da tiempo a que el aviso llegue a todos
const GRID = [ - 0.8, 0.8, - 2.4, 2.4 ]; // puestos de salida, a los lados del centro

const MODELS = {
	'vehicle-truck-yellow': yellow, 'vehicle-truck-green': green, 'vehicle-truck-purple': purple, 'vehicle-truck-red': red,
	'track-straight': straight, 'track-corner': corner, 'track-finish': finish,
	'decoration-empty': empty, 'decoration-forest': forest, 'decoration-tents': tents,
};

const $ = ( id ) => document.getElementById( id );

function el( tag, props = {}, ...children ) {

	const node = Object.assign( document.createElement( tag ), props );
	node.append( ...children );
	return node;

}

// ─── Datos guardados en el teléfono ───────────────────────

function load( key, fallback ) {

	try { return JSON.parse( localStorage.getItem( 'minicarrera.' + key ) ) ?? fallback; } catch { return fallback; }

}

function save( key, value ) {

	try { localStorage.setItem( 'minicarrera.' + key, JSON.stringify( value ) ); return true; } catch { return false; }

}

let tracks = load( 'pistas', [] );
tracks = Array.isArray( tracks ) ? tracks.filter( isValidTrack ) : [];
let times = load( 'tiempos2', {} ); // { idPista: [ mejores ] }
const oldCar = load( 'auto', 'yellow' ); // hasta la versión 1.1 el auto era solo un color
let car = load( 'auto2', { chassis: oldCar, color: oldCar } );
if ( ! CHASSIS[ car?.chassis ] || ! COLORS[ car?.color ] ) car = { chassis: 'yellow', color: 'yellow' };
let laps = cleanLaps( load( 'vueltas', 2 ) );
let level = load( 'rivales', 'none' );
if ( ! LEVELS[ level ] ) level = 'none';
let nick = String( load( 'nombre', '' ) ).slice( 0, 14 );
let muted = load( 'silencio', false );

const allTracks = () => [ DEFAULT_TRACK, ...tracks ];
const findTrack = ( id ) => allTracks().find( ( t ) => t.id === id ) ?? DEFAULT_TRACK;
const seconds = ( t ) => t.toFixed( 2 ).replace( '.', ',' );
const clock = ( t ) => String( Math.floor( t / 60 ) ).padStart( 2, '0' ) + ':' + String( Math.floor( t % 60 ) ).padStart( 2, '0' );

function drawTrack( svg, path ) {

	const { viewBox, content } = trackSvg( path );
	svg.setAttribute( 'viewBox', viewBox );
	svg.innerHTML = content;
	return svg;

}

const newSvg = () => document.createElementNS( 'http://www.w3.org/2000/svg', 'svg' );

// ─── Escena ───────────────────────────────────────────────

const renderer = new THREE.WebGLRenderer( { antialias: true, powerPreference: 'high-performance' } );
let pixelRatio = Math.min( window.devicePixelRatio, 2 );
renderer.setPixelRatio( pixelRatio );
let cameraRig = null;
fitScreen();
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
$( 'stage' ).appendChild( renderer.domElement );
window.addEventListener( 'resize', fitScreen );
window.addEventListener( 'orientationchange', () => setTimeout( fitScreen, 300 ) );
setTimeout( fitScreen, 500 ); // el iPhone corrige sus medidas un momento después de abrir

// En iPhone, innerHeight puede dejar fuera el borde inferior (desde el inicio del
// teléfono o bajo la barra de Safari) y ahí se veía una franja: se usa el alto completo.
function fitScreen() {

	const probe = document.getElementById( 'full' );
	const standalone = navigator.standalone === true && window.innerHeight > window.innerWidth;
	const height = Math.max( window.innerHeight, probe.offsetHeight, standalone ? window.screen.height : 0 );
	renderer.setSize( window.innerWidth, height );
	cameraRig?.resize( window.innerWidth, height );
	document.getElementById( 'zone' ).style.height = height + 'px';

}

const scene = new THREE.Scene();
scene.background = new THREE.Color( 0xadb2ba );
scene.fog = new THREE.Fog( 0xadb2ba, 32, 64 );

const sun = new THREE.DirectionalLight( 0xffffff, 3 );
sun.castShadow = true;
sun.shadow.mapSize.setScalar( 2048 );
sun.shadow.camera.near = 0.5;
sun.shadow.camera.far = 60;
Object.assign( sun.shadow.camera, { left: - 22, right: 22, top: 22, bottom: - 22 } );
sun.shadow.radius = 3;
scene.add( sun );
scene.add( new THREE.HemisphereLight( 0xc8d8e8, 0x7a8a5a, 2.3 ) );

async function loadModels() {

	const colormap = new THREE.TextureLoader().load( colormapUrl );
	colormap.colorSpace = THREE.SRGBColorSpace;
	colormap.flipY = false;

	// Todos los modelos comparten una sola textura de colores.
	const loader = new GLTFLoader();
	loader.register( () => ( { name: 'SHARED_COLORMAP', loadTexture: () => Promise.resolve( colormap ) } ) );

	const models = {};

	await Promise.all( Object.entries( MODELS ).map( async ( [ name, bytes ] ) => {

		const { scene: root } = await loader.parseAsync( bytes.slice().buffer, '' );
		const meshes = [];
		root.traverse( ( c ) => { if ( c.isMesh ) { c.material.side = THREE.FrontSide; meshes.push( c ); } } );
		if ( name.startsWith( 'vehicle-' ) ) root.scale.setScalar( 0.5 );
		if ( meshes.length === 1 ) meshes[ 0 ].removeFromParent();
		models[ name ] = meshes.length === 1 ? meshes[ 0 ] : root;

	} ) );

	const image = new Image();
	image.src = colormapUrl;
	await image.decode();
	const canvas = el( 'canvas', { width: image.width, height: image.height } );
	const context = canvas.getContext( '2d' );
	context.drawImage( image, 0, 0 );
	return { models, garage: new Garage( models, context.getImageData( 0, 0, image.width, image.height ) ) };

}

function createPhysics( cells ) {

	const settings = createWorldSettings();
	settings.gravity = [ 0, - 9.81, 0 ];
	const moving = addBroadphaseLayer( settings );
	const fixed = addBroadphaseLayer( settings );
	const OL_MOVING = addObjectLayer( settings, moving );
	const OL_STATIC = addObjectLayer( settings, fixed );
	// Los autos chocan con los muros pero no entre sí: se atraviesan.
	enableCollision( settings, OL_MOVING, OL_STATIC );

	const world = createWorld( settings );
	world._OL_MOVING = OL_MOVING;
	world._OL_STATIC = OL_STATIC;

	buildWallColliders( world, null, cells );
	rigidBody.create( world, {
		shape: box.create( { halfExtents: [ 60, 0.01, 60 ] } ),
		motionType: MotionType.STATIC,
		objectLayer: OL_STATIC,
		position: [ 0, - 0.125, 0 ],
		friction: 5,
		restitution: 0,
	} );

	return world;

}

async function init() {

	const { models, garage } = await loadModels();
	registerAll();

	const player = { vehicle: new Vehicle(), progress: null, bot: null, name: 'Tú' };
	player.vehicle.init( garage.build( car ) );
	scene.add( player.vehicle.container );
	sun.target = player.vehicle.container;

	let cars = [ player ];
	let track, path, world, scenery;

	const cam = new Camera();
	cameraRig = cam;
	fitScreen();
	cam.camera.far = 90;
	cam.leadFactor = 0.15; // el auto va casi centrado, con un poco más de vista hacia adelante
	cam.deadzoneRadius = 1.5;
	cam.cameraSmoothing = 4;
	cam.camera.zoom = ZOOM.menu;
	cam.camera.updateProjectionMatrix();

	const controls = new Controls( $( 'zone' ) );
	const smoke = new SmokeTrails( scene );
	const marks = new DriftMarks( scene, 'pendiente' );
	const audio = new GameAudio();
	audio.init( cam.camera, player.vehicle.container );

	const minimap = new Minimap( $( 'minimap' ) );

	let mode = 'loading'; // menu | tracks | editor | race | done
	let raceTime = 0;
	let countdown = 0;
	let room = null; // sala online, si hay
	let raceNumber = 0; // carrera de la sala que se está corriendo
	let racing = false; // participo en ella
	let accumulator = 0;

	// ─── Circuito y rivales ────────────────────────────────

	function setTrack( next, remember = true ) {

		if ( scenery ) {

			scenery.removeFromParent();
			scenery.traverse( ( c ) => { if ( c.isInstancedMesh ) c.dispose(); } );

		}

		track = next;
		path = worldPath( track );
		const cells = track.id === 'default' ? null : cellsFromPath( path );
		scenery = buildTrack( scene, models, cells );
		removeBots();
		world = createPhysics( cells );
		player.vehicle.physicsWorld = world;
		player.vehicle.rigidBody = createSphereBody( world, null );
		marks.setTrack( track.id );
		if ( remember ) save( 'pista', track.id );

	}

	function removeModel( c ) {

		c.vehicle.container.removeFromParent();
		for ( const m of c.materials ) m.dispose();
		disposeCar( c.vehicle.model );

	}

	function removeBots() {

		for ( const c of cars ) if ( c.bot ) {

			removeModel( c );
			rigidBody.remove( world, c.vehicle.rigidBody );

		} else if ( c.peer ) removeModel( c );

		cars = [ player ];

	}

	// Material propio, para volverlo translúcido al atravesarlo.
	function ownMaterials( vehicle ) {

		const materials = [];
		vehicle.container.traverse( ( c ) => {

			if ( ! c.isMesh ) return;
			c.material = c.material.clone();
			c.material.transparent = true;
			materials.push( c.material );

		} );
		return materials;

	}

	function addBots() {

		// Autos y colores distintos entre sí y del jugador.
		const pick = ( options, mine ) => Object.keys( options ).filter( ( k ) => k !== mine ).sort( () => Math.random() - 0.5 );
		const colors = pick( COLORS, car.color ), chassis = pick( CHASSIS, car.chassis );

		for ( let i = 0; i < 3; i ++ ) {

			const vehicle = new Vehicle();
			vehicle.physicsWorld = world;
			vehicle.rigidBody = createSphereBody( world, null );
			scene.add( vehicle.init( garage.build( { chassis: chassis[ i ], color: colors[ i ] } ) ) );

			const materials = ownMaterials( vehicle );

			cars.push( { vehicle, materials, progress: null, bot: new Bot( path, level, i ), name: COLORS[ colors[ i ] ].name, color: colors[ i ] } );

		}

	}

	// ─── Pantallas ─────────────────────────────────────────

	function setMode( next ) {

		mode = next;
		document.body.dataset.mode = next;
		document.body.classList.toggle( 'online', room !== null );
		controls.release();

	}

	function startRace() {

		removeBots();
		if ( level !== 'none' ) addBots();

		cars.forEach( ( c, i ) => {

			c.vehicle.reset( startPose( path, cars.length > 1 ? GRID[ i ] : 0 ) );
			c.progress = new Progress( path, lapCount() );

		} );

		racing = false;
		begin( COUNTDOWN );

	}

	// Común a las carreras locales y online: los autos ya están en su lugar.
	function begin( wait ) {

		drawMinimap();
		raceTime = 0;
		countdown = wait;
		accumulator = 0;
		cam.initialized = false;
		$( 'hint' ).classList.remove( 'gone' );
		$( 'split' ).getAnimations().forEach( ( a ) => a.cancel() );
		drawHud();
		setMode( 'race' );

	}

	function drawMinimap() {

		minimap.setup( path, cars.map( ( c ) => ( { color: colorCss( c === player ? car.color : c.color ) } ) ) );

	}

	// En una sala, las vueltas las elige quien manda.
	function lapCount() {

		return room && ! room.isHost ? cleanLaps( room.host.info?.laps ) : laps;

	}

	const lapsText = ( n ) => n === 1 ? '1 vuelta' : `${ n } vueltas`;

	// Hay récords por cada cantidad de vueltas; los de 2 usan solo el nombre de la pista.
	const recordKey = ( id, n = lapCount() ) => n === 2 ? id : `${ id }/${ n }`;

	function forgetTimes( id ) {

		for ( let n = 1; n <= MAX_LAPS; n ++ ) delete times[ recordKey( id, n ) ];
		save( 'tiempos2', times );

	}

	function drawBest() {

		const best = times[ recordKey( track.id ) ]?.[ 0 ];
		$( 'best' ).textContent = best ? `Tu récord a ${ lapsText( laps ) }: ${ seconds( best ) } s` : `Todavía sin récord a ${ lapsText( laps ) }`;

	}

	function drawLaps() {

		const n = lapCount(), guest = room !== null && ! room.isHost;

		for ( const box of document.querySelectorAll( '.laps' ) ) {

			const [ less, more ] = box.querySelectorAll( 'button' );
			box.querySelector( 'b' ).textContent = n;
			less.hidden = more.hidden = guest;
			less.disabled = n <= 1;
			more.disabled = n >= MAX_LAPS;

		}

	}

	function changeLaps( by ) {

		laps = Math.max( 1, Math.min( MAX_LAPS, laps + by ) );
		save( 'vueltas', laps );
		drawLaps();
		if ( room ) room.sendInfo(); else drawBest();

	}

	function showMenu() {

		removeBots();
		player.vehicle.model.rotation.y = 0;
		player.vehicle.reset( menuPose( path ) );
		player.progress = null;
		cam.initialized = false;
		drawBest();
		drawLaps();
		$( 'track-name' ).textContent = track.name;
		$( 'car-name' ).textContent = CHASSIS[ car.chassis ].name;
		$( 'car-dot' ).style.background = colorCss( car.color );
		drawTrack( $( 'track-map' ), track.path );
		setMode( 'menu' );

	}

	function put( id, text ) {

		if ( $( id ).textContent !== text ) $( id ).textContent = text;

	}

	function drawHud() {

		put( 'clock', clock( raceTime ) );
		put( 'lap', `Vuelta ${ Math.min( player.progress.laps, player.progress.lapTimes.length + 1 ) }/${ player.progress.laps }` );
		$( 'place' ).hidden = cars.length === 1;
		if ( cars.length > 1 ) put( 'place', `${ ranking( cars ).indexOf( player ) + 1 }.º de ${ cars.length }` );
		minimap.update( cars.map( ( c ) => c.vehicle.container.position ) );
		put( 'count', countdown > 0 ? String( Math.min( 3, Math.ceil( countdown / ( racing ? 1 : COUNTDOWN / 3 ) ) ) ) : '' );

	}

	function flash( text ) {

		$( 'split' ).textContent = text;
		$( 'split' ).animate( [ { opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'none', offset: 0.12 }, { opacity: 1, offset: 0.8 }, { opacity: 0 } ], { duration: 1800 } );

	}

	function row( position, text, mine, name ) {

		const li = el( 'li', { className: mine ? 'mine' : '' }, el( 'span', { textContent: position } ) );
		if ( name ) li.append( el( 'b', { textContent: name } ) );
		li.append( el( 'em', { textContent: text } ) );
		return li;

	}

	// Online, un rival con mejor tiempo puede aparecer un instante después de llegar yo.
	function drawStandings() {

		const place = ranking( cars ).indexOf( player ) + 1;
		$( 'outcome' ).textContent = place === 1 ? '¡Ganaste!' : `Llegaste ${ place }.º de ${ cars.length }`;

		$( 'table' ).replaceChildren( ...ranking( cars ).map( ( c, i ) =>
			row( `${ i + 1 }.º`, c.progress.finishedAt === null ? 'en pista' : seconds( c.progress.finishedAt ), c === player, c.name ) ) );

	}

	function showResult() {

		const t = Math.round( raceTime * 100 ) / 100;
		const key = recordKey( track.id, player.progress.laps );
		const before = times[ key ] ?? [];
		const list = [ ...before, t ].sort( ( a, b ) => a - b ).slice( 0, 5 );
		if ( allTracks().some( ( t ) => t.id === track.id ) ) { // las pistas de un amigo no se guardan aquí

			times[ key ] = list;
			save( 'tiempos2', times );

		}

		const record = ! before.length || t < before[ 0 ];
		$( 'badge' ).textContent = record ? 'Nuevo récord' : `A ${ seconds( t - before[ 0 ] ) } s de tu récord`;
		$( 'badge' ).classList.toggle( 'record', record );
		$( 'laps' ).textContent = player.progress.laps > 3
			? `${ lapsText( player.progress.laps ) }, la mejor en ${ seconds( Math.min( ...player.progress.lapTimes ) ) }`
			: player.progress.lapTimes.map( ( l, i ) => `Vuelta ${ i + 1 }: ${ seconds( l ) }` ).join( '   ' );

		$( 'again' ).textContent = racing && ! room?.isHost ? 'Volver a la sala' : 'Otra vez';
		$( 'menu' ).textContent = racing ? 'Volver a la sala' : 'Volver al menú';
		$( 'menu' ).hidden = racing && ! room?.isHost;

		if ( cars.length > 1 ) {

			drawStandings();

		} else {

			$( 'outcome' ).textContent = 'Tu tiempo';
			const mine = list.indexOf( t );
			$( 'table' ).replaceChildren( ...list.map( ( value, i ) => row( '#' + ( i + 1 ), seconds( value ) + ' segundos', i === mine ) ) );

		}

		setMode( 'done' );

		const start = performance.now();
		( function count( now ) {

			const p = Math.min( 1, Math.max( 0, now - start ) / 900 );
			$( 'score' ).textContent = seconds( t * ( 1 - ( 1 - p ) ** 3 ) );
			if ( p < 1 && mode === 'done' ) requestAnimationFrame( count );

		} )( start );

	}

	// ─── Garaje ────────────────────────────────────────────

	const colorCss = ( color ) => '#' + COLORS[ color ].hex.toString( 16 ).padStart( 6, '0' );

	function changeCar( change ) {

		car = { ...car, ...change };
		save( 'auto2', car );
		const { vehicle } = player;
		const angle = vehicle.model.rotation.y;
		disposeCar( vehicle.model );
		vehicle.init( garage.build( car ) );
		vehicle.model.rotation.y = angle;
		drawGarage();

	}

	function drawGarage() {

		$( 'chassis-name' ).textContent = CHASSIS[ car.chassis ].name;
		for ( const input of document.querySelectorAll( '[name=color]' ) ) input.checked = input.value === car.color;

	}

	function nextChassis( by ) {

		const all = Object.keys( CHASSIS );
		changeCar( { chassis: all[ ( all.indexOf( car.chassis ) + by + all.length ) % all.length ] } );

	}

	$( 'colors' ).replaceChildren( ...Object.keys( COLORS ).map( ( color ) => {

		const input = el( 'input', { type: 'radio', name: 'color', value: color, id: 'color-' + color, onchange: () => changeCar( { color } ) } );
		input.setAttribute( 'aria-label', COLORS[ color ].name );
		const dot = el( 'i' );
		dot.style.background = colorCss( color );
		return el( 'label', {}, input, dot );

	} ) );

	// ─── Lista de pistas ───────────────────────────────────

	function showTracks() {

		$( 'track-list' ).replaceChildren( ...allTracks().map( ( t ) => {

			const best = times[ recordKey( t.id ) ]?.[ 0 ];
			const pick = el( 'button', { className: 'pick', onclick() { setTrack( t ); goHome(); } },
				drawTrack( newSvg(), t.path ),
				el( 'span', {}, el( 'b', { textContent: t.name } ), el( 'small', { textContent: ( best ? `Récord: ${ seconds( best ) }` : 'Sin récord' ) + ` (${ lapsText( lapCount() ) })` } ) ) );
			if ( t.id === track.id ) pick.setAttribute( 'aria-current', 'true' );
			const li = el( 'li', {}, pick );

			const actions = el( 'div' );
			if ( t !== DEFAULT_TRACK ) actions.append( el( 'button', { textContent: 'Editar', onclick: () => openEditor( t ) } ), sureButton( 'Borrar', () => deleteTrack( t ) ) );
			if ( best ) actions.append( sureButton( 'Borrar récord', () => {

				delete times[ recordKey( t.id ) ];
				save( 'tiempos2', times );
				showTracks();

			} ) );
			if ( actions.children.length ) li.append( actions );

			return li;

		} ) );

		setMode( 'tracks' );

	}

	// Botón que pide un segundo toque antes de borrar.
	function sureButton( text, action ) {

		const button = el( 'button', { textContent: text, onclick() {

			if ( button.dataset.sure ) { action(); return; }
			button.dataset.sure = '1';
			button.textContent = '¿Seguro?';
			setTimeout( () => { delete button.dataset.sure; button.textContent = text; }, 3000 );

		} } );
		return button;

	}

	function deleteTrack( t ) {

		tracks = tracks.filter( ( other ) => other !== t );
		forgetTimes( t.id );
		save( 'pistas', tracks );
		if ( track.id === t.id ) setTrack( DEFAULT_TRACK );
		showTracks();

	}

	// ─── Editor ────────────────────────────────────────────

	let editing = null; // pista que se modifica, o null si es nueva

	const editor = new Editor( $( 'grid' ), ( e ) => {

		$( 'tip' ).textContent = e.message || ( e.closed ? 'Lista. Toca una recta para mover la meta'
			: e.path.length ? 'Sigue hasta volver al punto blanco' : 'Dibuja la pista arrastrando el dedo' );
		$( 'undo' ).disabled = $( 'clear' ).disabled = ! e.path.length;
		$( 'reverse' ).disabled = $( 'save' ).disabled = ! e.closed;
		saveDraft();

	} );

	// Una pista nueva a medio dibujar no se pierde si se cierra la app.
	function saveDraft() {

		if ( mode === 'editor' && ! editing ) save( 'borrador', { path: editor.path, closed: editor.closed, name: $( 'name' ).value } );

	}

	function openEditor( t ) {

		editing = t;
		const draft = t ? { path: t.path, closed: true, name: t.name } : load( 'borrador', null );
		$( 'name' ).value = draft?.name || `Pista ${ tracks.length + 1 }`;
		setMode( 'editor' );
		editor.open( Array.isArray( draft?.path ) ? draft.path : [], !! draft?.closed );

	}

	function saveTrack() {

		const name = $( 'name' ).value.trim() || `Pista ${ tracks.length + 1 }`;
		const next = { id: editing?.id ?? 'p' + Date.now(), name, path: editor.path };
		if ( ! isValidTrack( next ) ) return;

		const list = editing ? tracks.map( ( t ) => t === editing ? next : t ) : [ ...tracks, next ];

		if ( ! save( 'pistas', list ) ) {

			$( 'tip' ).textContent = 'No se pudo guardar: este navegador no permite almacenar datos';
			return;

		}

		tracks = list;

		// Si cambió el recorrido, los tiempos anteriores ya no valen.
		if ( editing && JSON.stringify( editing.path ) !== JSON.stringify( next.path ) ) {

			forgetTimes( next.id );

		}

		if ( ! editing ) save( 'borrador', null );
		setTrack( next );
		goHome();

	}

	// ─── Online ────────────────────────────────────────────

	const number = ( v, limit ) => Number.isFinite( v ) ? Math.max( - limit, Math.min( limit, v ) ) : 0;
	const cleanName = ( v ) => typeof v === 'string' && v.trim() ? v.trim().slice( 0, 14 ) : 'Amigo';
	const cleanCar = ( v ) => CHASSIS[ v?.chassis ] && COLORS[ v?.color ] ? { chassis: v.chassis, color: v.color } : { chassis: 'yellow', color: 'yellow' };

	function cleanTrack( t ) {

		if ( t?.id === 'default' ) return DEFAULT_TRACK;
		const inside = ( [ x, z ] ) => x >= 0 && x < COLS && z >= 0 && z < ROWS;
		return isValidTrack( t ) && t.path.every( inside ) ? { id: t.id.slice( 0, 40 ), name: t.name.slice( 0, 24 ), path: t.path } : null;

	}

	const webAddress = () => /^https?:$/.test( location.protocol ) && ! location.hostname.endsWith( '.invalid' ) ? location.origin + location.pathname : WEB_URL;
	const invitation = () => webAddress() + '#sala-' + room.code;

	function enterRoom( code, isCreator ) {

		leaveRoom();
		raceNumber = 0;
		history.replaceState( null, '', '#sala-' + code );

		room = new Room( code, isCreator, () => ( {
			name: nick || 'Amigo', car, race: raceNumber,
			// Quien manda decide la pista y avisa cuánto falta para salir.
			track: room.isHost ? { id: track.id, name: track.name, path: track.path } : undefined,
			laps: room.isHost ? laps : undefined,
			left: racing && room.isHost ? ( countdown > 0 ? countdown : - raceTime ) : undefined,
		} ), {
			change: () => { if ( mode === 'lobby' ) drawLobby(); },
			info: onInfo,
			pos: onPosition,
			leave( peer ) {

				const c = cars.find( ( other ) => other.peer === peer.id );
				if ( ! c || c.progress.finishedAt !== null ) return; // si ya llegó, conserva su resultado
				removeModel( c );
				cars = cars.filter( ( other ) => other !== c );
				if ( racing ) drawMinimap();

			},
		} );
		showLobby();

	}

	function leaveRoom() {

		if ( ! room ) return;
		room.close();
		room = null;
		racing = false;
		history.replaceState( null, '', location.pathname + location.search );
		setTrack( findTrack( load( 'pista', 'default' ) ) );

	}

	function onInfo( peer ) {

		if ( ! room || peer !== room.host ) return;
		const { info } = peer;
		const next = cleanTrack( info.track );
		const idle = mode !== 'race' && mode !== 'done';

		if ( next && idle && JSON.stringify( next.path ) !== JSON.stringify( track.path ) ) {

			setTrack( next, false );
			player.vehicle.reset( menuPose( path ) );

		}

		if ( Number.isInteger( info.race ) && info.race > raceNumber ) {

			raceNumber = info.race;
			if ( info.left > 0.3 && mode !== 'editor' ) {

				if ( next && JSON.stringify( next.path ) !== JSON.stringify( track.path ) ) setTrack( next, false );
				startOnline( Math.min( info.left, ONLINE_COUNTDOWN ) );

			}

		}

	}

	function startOnline( wait ) {

		removeBots();
		// Cada uno en su puesto, en el mismo orden en todos los teléfonos.
		const place = [ room.id, ...room.peers.keys() ].sort().indexOf( room.id );
		player.vehicle.reset( startPose( path, GRID[ place % 4 ], - 2.2 * ( ( place >> 2 ) % 2 ) ) );
		player.progress = new Progress( path, lapCount() );
		racing = true;
		begin( wait );
		sendPosition();

	}

	function hostStart() {

		if ( ! room?.isHost ) return;
		raceNumber = Math.max( raceNumber, ...[ ...room.peers.values() ].map( ( p ) => Number.isInteger( p.info?.race ) ? p.info.race : 0 ) ) + 1;
		startOnline( ONLINE_COUNTDOWN );
		room.sendInfo();
		for ( const wait of [ 300, 700, 1200 ] ) setTimeout( () => room?.sendInfo(), wait ); // por si se pierde un aviso

	}

	function sendPosition() {

		if ( ! room || ! racing || ( mode !== 'race' && mode !== 'done' ) ) return;
		const { vehicle, progress } = player;
		const round = ( v ) => Math.round( v * 100 ) / 100;
		room.send( 'pos', { race: raceNumber, x: round( vehicle.spherePos.x ), z: round( vehicle.spherePos.z ), a: round( vehicle.heading() ), d: round( progress.distance ), f: progress.finishedAt } );

	}

	setInterval( sendPosition, 80 );

	function onPosition( peer, m ) {

		if ( ! racing || m.race !== raceNumber || ! peer.info ) return;
		let c = cars.find( ( other ) => other.peer === peer.id );

		if ( ! c ) {

			const look = cleanCar( peer.info.car );
			const vehicle = new Vehicle();
			scene.add( vehicle.init( garage.build( look ) ) );
			vehicle.bodyNode.position.y = 0.3;
			c = { vehicle, materials: ownMaterials( vehicle ), peer: peer.id, trail: new Trail(), progress: { finishedAt: null, distance: 0 }, name: cleanName( peer.info.name ), color: look.color };
			cars.push( c );
			drawMinimap();

		}

		c.trail.push( m.at, number( m.x, 100 ), number( m.z, 100 ), number( m.a, 7 ) );
		c.progress.distance = number( m.d, 1e5 );

		if ( c.progress.finishedAt === null && Number.isFinite( m.f ) && m.f > 0 ) {

			c.progress.finishedAt = m.f;
			if ( mode === 'done' ) drawStandings();

		}

	}

	function moveRemote( c, dt ) {

		const at = c.trail.read();
		if ( ! at ) return;
		const box = c.vehicle.container;
		const speed = Math.hypot( at.x - box.position.x, at.z - box.position.z ) / Math.max( dt, 0.001 );
		box.position.set( at.x, 0, at.z );
		box.rotation.set( 0, at.angle, 0 );
		for ( const wheel of c.vehicle.wheels ) wheel.rotation.x += Math.min( speed, 20 ) * dt * 4;

	}

	function showLobby() {

		removeBots();
		racing = false;
		player.vehicle.model.rotation.y = 0;
		player.vehicle.reset( menuPose( path ) );
		player.progress = null;
		cam.initialized = false;
		$( 'nick' ).value = nick;
		$( 'invite-link' ).textContent = invitation();
		setMode( 'lobby' );
		drawLobby();

	}

	function drawLobby() {

		const { isHost, ready, host } = room;
		const others = [ ...room.peers.values() ].filter( ( p ) => p.info );
		const people = [ { name: ( nick || 'Amigo' ) + ' (tú)', color: car.color, boss: isHost }, ...others.map( ( p ) => ( { name: cleanName( p.info.name ), color: cleanCar( p.info.car ).color, boss: p === host } ) ) ];

		$( 'people' ).replaceChildren( ...people.map( ( p ) => {

			const dot = el( 'i' );
			dot.style.background = colorCss( p.color );
			return el( 'li', {}, dot, el( 'b', { textContent: p.name } ), el( 'em', { textContent: p.boss && ready ? 'Anfitrión' : '' } ) );

		} ) );

		const running = ! isHost && host.info?.left < 0;
		$( 'lobby-status' ).textContent = ! room.connected ? 'Conectando…' : ! ready ? 'Buscando la sala…'
			: running ? 'Hay una carrera en curso; entras en la próxima'
				: ! isHost ? `Esperando a que ${ cleanName( host.info?.name ) } empiece`
					: others.length ? 'Cuando estén todos, empieza la carrera' : 'Comparte el enlace para que entren tus amigos';
		$( 'lobby-track' ).textContent = track.name;
		drawLaps();
		$( 'lobby-tracks' ).hidden = $( 'lobby-start' ).hidden = ! isHost;

	}

	async function share() {

		const url = invitation(), text = '¡Corre conmigo en Mini Carrera!';

		if ( window.Android?.share ) { window.Android.share( text + ' ' + url ); return; }

		if ( navigator.share ) {

			try { await navigator.share( { title: 'Mini Carrera', text, url } ); return; } catch ( e ) { if ( e.name === 'AbortError' ) return; }

		}

		try { await navigator.clipboard.writeText( url ); $( 'invite' ).textContent = 'Enlace copiado'; } catch { $( 'invite' ).textContent = 'Copia el enlace de abajo'; }
		setTimeout( () => { $( 'invite' ).textContent = 'Invitar amigos'; }, 2500 );

	}

	// La pantalla de inicio: la sala si estoy en una, o el menú.
	function goHome() {

		if ( room ) showLobby(); else showMenu();

	}

	// ─── Botones ───────────────────────────────────────────

	function drawMute() {

		$( 'mute' ).setAttribute( 'aria-pressed', muted );
		audio.listener.setMasterVolume( muted ? 0 : 1 );

	}

	$( 'play' ).onclick = $( 'restart' ).onclick = startRace;
	$( 'again' ).onclick = () => { if ( ! room ) startRace(); else if ( room.isHost ) hostStart(); else showLobby(); };
	$( 'menu' ).onclick = $( 'home' ).onclick = $( 'tracks-back' ).onclick = goHome;
	$( 'online' ).onclick = () => { if ( ONLINE ) enterRoom( newCode(), true ); else setMode( 'web' ); };
	$( 'online' ).hidden = ! WEB_READY;
	$( 'web-back' ).onclick = showMenu;
	$( 'invite' ).onclick = share;
	$( 'lobby-start' ).onclick = hostStart;
	$( 'lobby-tracks' ).onclick = showTracks;
	$( 'lobby-garage' ).onclick = () => $( 'open-garage' ).onclick();
	$( 'lobby-leave' ).onclick = () => { leaveRoom(); showMenu(); };
	$( 'nick' ).oninput = () => { nick = $( 'nick' ).value.trim().slice( 0, 14 ); save( 'nombre', nick ); drawLobby(); room.sendInfo(); };
	$( 'open-tracks' ).onclick = $( 'editor-back' ).onclick = showTracks;
	$( 'new-track' ).onclick = () => openEditor( null );
	$( 'undo' ).onclick = () => editor.undo();
	$( 'clear' ).onclick = () => editor.clear();
	$( 'reverse' ).onclick = () => editor.reverse();
	$( 'save' ).onclick = saveTrack;
	$( 'name' ).oninput = saveDraft;
	$( 'mute' ).onclick = () => { muted = ! muted; save( 'silencio', muted ); drawMute(); };

	function choice( name, value, onPick ) {

		for ( const input of document.querySelectorAll( `[name=${ name }]` ) ) {

			input.checked = input.value === value;
			input.onchange = () => onPick( input.value );

		}

	}

	for ( const box of document.querySelectorAll( '.laps' ) ) {

		const [ less, more ] = box.querySelectorAll( 'button' );
		less.onclick = () => changeLaps( - 1 );
		more.onclick = () => changeLaps( 1 );

	}

	$( 'open-garage' ).onclick = () => { drawGarage(); setMode( 'garage' ); };
	$( 'garage-back' ).onclick = goHome;
	$( 'chassis-prev' ).onclick = () => nextChassis( - 1 );
	$( 'chassis-next' ).onclick = () => nextChassis( 1 );
	choice( 'level', level, ( value ) => { level = value; save( 'rivales', level ); } );

	window.addEventListener( 'keydown', ( e ) => {

		if ( e.code === 'KeyR' && ! room && ( mode === 'race' || mode === 'done' ) ) startRace();

	} );

	// Botón «atrás» de Android: true si había una pantalla a la que volver.
	window.goBack = () => {

		if ( mode === 'editor' ) showTracks();
		else if ( mode === 'menu' || mode === 'loading' ) return false;
		else if ( mode === 'lobby' ) { leaveRoom(); showMenu(); }
		else goHome();
		return true;

	};

	// ─── Bucle ─────────────────────────────────────────────

	const forward = new THREE.Vector3();
	const lead = new THREE.Vector3();
	const IDLE = { x: 0, power: 0 };
	let ticks = 0;

	const contacts = {
		onContactAdded( a, b ) {

			const body = player.vehicle.rigidBody;
			if ( a !== body && b !== body ) return;
			if ( TEST ) window.hits = ( window.hits ?? 0 ) + 1;
			forward.set( 0, 0, 1 ).applyQuaternion( player.vehicle.container.quaternion );
			audio.playImpact( Math.abs( player.vehicle.modelVelocity.dot( forward ) ) );

		}
	};

	function step( steer ) {

		const active = ( mode === 'race' || mode === 'done' ) && player.progress !== null;

		if ( active && countdown > 0 ) {

			countdown -= STEP;
			if ( countdown <= 0 ) { flash( '¡Ya!' ); $( 'hint' ).classList.add( 'gone' ); }

		}

		const go = active && countdown <= 0;
		updateWorld( world, contacts, STEP );
		if ( go ) raceTime += STEP;

		for ( const c of cars ) if ( ! c.peer ) {

			c.vehicle.lastPos.copy( c.vehicle.container.position );
			c.vehicle.lastQuat.copy( c.vehicle.container.quaternion );

			let input = IDLE;
			if ( go && c.progress.finishedAt === null ) input = c.bot ? c.bot.drive( c.vehicle, c.progress ) : { x: steer, power: 1 };
			c.vehicle.update( STEP, input );

			if ( ! go ) continue;
			const event = c.progress.step( c.vehicle.spherePos, raceTime );
			if ( c === player && event === 'lap' ) flash( seconds( c.progress.lapTimes.at( - 1 ) ) );
			if ( c === player && event === 'finish' ) showResult();
			else if ( event === 'finish' && mode === 'done' ) drawStandings();

		}

		if ( ++ ticks % 2 === 0 ) {

			smoke.update( STEP * 2, player.vehicle );
			marks.update( STEP * 2, player.vehicle );

		}

	}

	let previous = performance.now();
	let slow = 0;
	let frames = 0;

	function frame( now ) {

		$( 'version' ).textContent = 'v' + VERSION;

	// Abierta desde el inicio, la página puede quedar días en memoria: al volver a
	// ella se busca si hay una versión nueva y se carga.
	const checkVersion = async () => {

		if ( document.visibilityState !== 'visible' || mode !== 'menu' || ! UPDATES || ! /^https?:$/.test( location.protocol ) || location.hostname.endsWith( '.invalid' ) ) return;

		try {

			const { version } = await ( await fetch( 'version.json', { cache: 'no-store' } ) ).json();
			if ( ! version || version === VERSION || sessionStorage.getItem( 'version' ) === version || mode !== 'menu' ) return;
			sessionStorage.setItem( 'version', version ); // un solo intento, para no recargar sin fin
			location.reload();

		} catch { /* sin conexión: se sigue con la que hay */ }

	};
	checkVersion();
	document.addEventListener( 'visibilitychange', checkVersion );
	requestAnimationFrame( frame );
		const elapsed = Math.max( 0, now - previous ) / 1000;
		previous = now;
		if ( mode === 'tracks' || mode === 'editor' ) { audio.update( elapsed, 0, 0, 0 ); return; } // la escena está tapada
		const dt = Math.min( elapsed, 0.1 );
		const steer = mode === 'race' ? controls.read() : 0;
		const { vehicle } = player;
		const position = vehicle.container.position;

		accumulator += dt;
		while ( accumulator >= STEP ) { accumulator -= STEP; step( steer ); }

		for ( const c of cars ) if ( c.peer ) moveRemote( c, dt ); else c.vehicle.showBetween( accumulator / STEP );

		for ( const c of cars ) if ( c !== player ) {

			const near = c.vehicle.container.position.distanceTo( position );
			const opacity = THREE.MathUtils.clamp( ( near - 0.6 ) / 1.2, 0.35, 1 );
			for ( const m of c.materials ) m.opacity = opacity;

		}

		sun.position.set( position.x + 11.4, 15, position.z - 5.3 );
		const mv = vehicle.modelVelocity;
		lead.set( 0, 0, 1 ).applyQuaternion( vehicle.container.quaternion ).multiplyScalar( ZOOM[ mode ] ? 0 : Math.hypot( mv.x, mv.z ) );
		cam.update( dt, position, lead );

		if ( mode === 'garage' ) vehicle.model.rotation.y += dt * 0.7;
		const zoom = ZOOM[ mode ] ?? 1;
		if ( Math.abs( cam.camera.zoom - zoom ) > 0.001 ) {

			cam.camera.zoom = THREE.MathUtils.lerp( cam.camera.zoom, zoom, 1 - Math.exp( - 4 * dt ) );
			cam.camera.updateProjectionMatrix();

		}

		const throttle = mode === 'race' && countdown <= 0 ? 1 - vehicle.slip * 0.6 : 0;
		audio.update( dt, vehicle.linearSpeed / MAX_SPEED, throttle, vehicle.driftIntensity );
		if ( mode === 'race' ) drawHud();
		renderer.render( scene, cam.camera );

		for ( const c of cars ) if ( ! c.peer ) c.vehicle.showReal();

		// Si el teléfono no llega a unos 45 cuadros por segundo, baja la resolución.
		if ( elapsed < 0.2 ) { frames ++; if ( elapsed > 0.022 ) slow ++; }
		if ( frames === 90 ) {

			if ( slow > 45 && pixelRatio > 1 ) {

				pixelRatio = Math.max( 1, pixelRatio * 0.8 );
				renderer.setPixelRatio( pixelRatio );

			}

			frames = slow = 0;

		}

	}

	drawMute();
	setTrack( findTrack( load( 'pista', 'default' ) ) );
	showMenu();

	// Un enlace de invitación abre directamente la sala.
	const joinFromLink = () => {

		const code = codeFromHash( location.hash );
		if ( ONLINE && code && code !== room?.code ) enterRoom( code, false );

	};
	joinFromLink();
	window.addEventListener( 'hashchange', joinFromLink );
	window.addEventListener( 'pagehide', () => room?.send( 'bye', {} ) );
	requestAnimationFrame( frame );

	if ( TEST ) window.test = { controls, get room() { return room; }, HANDLING, garage, changeCar, LEVELS, player, step, renderer, Bot, setTrack, startRace, showMenu, setLevel: ( l ) => { level = l; }, get cars() { return cars; }, get path() { return path; }, get mode() { return mode; } };

}

init().catch( ( e ) => {

	console.error( e );
	document.body.dataset.mode = 'error';

} );
