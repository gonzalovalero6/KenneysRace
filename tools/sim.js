// Corre carreras sin gráficos para ajustar los bots.
import { createWorldSettings, createWorld, addBroadphaseLayer, addObjectLayer, enableCollision, registerAll, updateWorld, rigidBody, box, MotionType } from 'crashcat';
import { Vehicle } from '../src/Vehicle.js';
import { buildWallColliders, createSphereBody } from '../src/Physics.js';
import { Progress } from '../src/Race.js';
import { Bot, BEST, LEVELS } from '../src/Bot.js';
import { DEFAULT_TRACK, cellsFromPath, startPose, worldPath } from '../src/Circuit.js';
registerAll();
const T = { clas: DEFAULT_TRACK.path,
	zig: [[1,3],[1,2],[1,1],[2,1],[2,2],[3,2],[3,1],[4,1],[4,2],[5,2],[5,1],[6,1],[6,2],[6,3],[6,4],[5,4],[5,5],[4,5],[4,4],[3,4],[3,5],[2,5],[2,4],[1,4]],
	ele: [[1,4],[1,5],[1,6],[1,7],[2,7],[3,7],[4,7],[4,6],[4,5],[5,5],[6,5],[6,4],[6,3],[6,2],[6,1],[5,1],[4,1],[3,1],[2,1],[1,1],[1,2],[1,3]],
	horq: [[0,5],[0,4],[0,3],[0,2],[0,1],[0,0],[1,0],[1,1],[1,2],[1,3],[1,4],[1,5],[2,5],[2,4],[2,3],[2,2],[2,1],[2,0],[3,0],[4,0],[4,1],[4,2],[4,3],[4,4],[4,5],[4,6],[4,7],[3,7],[2,7],[1,7],[0,7],[0,6]] };
const worlds = Object.fromEntries( Object.entries( T ).map( ( [ k, p ] ) => {
	const path = worldPath( { id: k === 'clas' ? 'default' : k, path: p } );
	const s = createWorldSettings(); s.gravity = [ 0, - 9.81, 0 ];
	const m = addBroadphaseLayer( s ), f = addBroadphaseLayer( s ), M = addObjectLayer( s, m ), S = addObjectLayer( s, f );
	enableCollision( s, M, S );
	const w = createWorld( s ); w._OL_MOVING = M; w._OL_STATIC = S;
	buildWallColliders( w, null, cellsFromPath( path ) );
	rigidBody.create( w, { shape: box.create( { halfExtents: [ 60, 0.01, 60 ] } ), motionType: MotionType.STATIC, objectLayer: S, position: [ 0, - 0.125, 0 ], friction: 5, restitution: 0 } );
	const v = new Vehicle(); v.physicsWorld = w; v.rigidBody = createSphereBody( w, null );
	return [ k, { path, w, v } ];
} ) );
function race( k, level, index = 1 ) {
	const { path, w, v } = worlds[ k ];
	v.reset( startPose( path ) );
	const p = new Progress( path, 2 ), bot = new Bot( path, level, index );
	let t = 0;
	while ( t < 75 && p.finishedAt === null ) { updateWorld( w, undefined, 1 / 120 ); t += 1 / 120; v.update( 1 / 120, bot.drive( v, p ) ); p.step( v.spherePos, t ); }
	return p.finishedAt ?? 120;
}
const base = { clas: 24, zig: 40, ele: 28, horq: 45 };
const score = ( L ) => Object.keys( T ).reduce( ( s, k ) => s + race( k, L ) / base[ k ], 0 ) / 4;
const R = { cut: [ 0, 2.6 ], wide: [ 0, 2.2 ], look: [ 0.5, 1.8 ], blend: [ 0.2, 1.8 ], gain: [ 2, 9 ], drift: [ 0, 1.4 ], calm: [ 0, 0.4 ] };
if ( process.argv[ 2 ] === 'search' ) {
	const end = Date.now() + 40000; let best = { ...BEST, delay: 0, sway: 0 }, s = score( best ), n = 0;
	while ( Date.now() < end ) {
		const c = { ...best }, wide = n < 0 ? 1 : 0.18;
		for ( const [ k, [ a, b ] ] of Object.entries( R ) ) if ( n < 0 || Math.random() < 0.5 ) c[ k ] = Math.max( a, Math.min( b, n < 0 ? a + Math.random() * ( b - a ) : c[ k ] + ( Math.random() - 0.5 ) * ( b - a ) * wide * 2 ) );
		const q = score( c ); n ++; if ( q < s ) { s = q; best = c; }
	}
	console.log( s.toFixed( 4 ), n, JSON.stringify( best, ( k, v ) => typeof v === 'number' ? + v.toFixed( 2 ) : v ), Object.keys( T ).map( ( k ) => k + ' ' + race( k, best ).toFixed( 1 ) ).join( ' ' ) );
} else for ( const k in T ) for ( const l in LEVELS ) console.log( k, l, [ 0, 1, 2, 0, 1, 2 ].map( ( i ) => race( k, l, i ).toFixed( 1 ) ).join( ' ' ) );
