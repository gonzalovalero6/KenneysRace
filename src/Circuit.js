// Un circuito es una lista ordenada de casillas que forma un anillo.
// La primera casilla es la meta y la segunda marca el sentido de la carrera.
import { CELL_RAW, GRID_SCALE } from './Track.js';

export const CELL = CELL_RAW * GRID_SCALE;
export const COLS = 9;
export const ROWS = 11;
export const MIN_CELLS = 6;

export const DEFAULT_TRACK = {
	id: 'default',
	name: 'Circuito clásico',
	path: [ [ 0, 0 ], [ 0, 1 ], [ 0, 2 ], [ - 1, 2 ], [ - 2, 2 ], [ - 2, 1 ], [ - 2, 0 ], [ - 2, - 1 ], [ - 3, - 1 ], [ - 3, - 2 ], [ - 3, - 3 ], [ - 2, - 3 ], [ - 1, - 3 ], [ 0, - 3 ], [ 0, - 2 ], [ 0, - 1 ] ],
};

const at = ( path, i ) => path[ ( i % path.length + path.length ) % path.length ];
const same = ( a, b ) => a[ 0 ] === b[ 0 ] && a[ 1 ] === b[ 1 ];
export const adjacent = ( a, b ) => Math.abs( a[ 0 ] - b[ 0 ] ) + Math.abs( a[ 1 ] - b[ 1 ] ) === 1;

export function direction( path, i ) {

	const a = at( path, i ), b = at( path, i + 1 );
	return [ b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] ];

}

export const isStraight = ( path, i ) => same( direction( path, i - 1 ), direction( path, i ) );
export const center = ( cell ) => [ ( cell[ 0 ] + 0.5 ) * CELL, ( cell[ 1 ] + 0.5 ) * CELL ];

export function isValidTrack( t ) {

	if ( ! t || typeof t.id !== 'string' || typeof t.name !== 'string' || ! Array.isArray( t.path ) || t.path.length < MIN_CELLS ) return false;
	if ( ! t.path.every( ( c ) => Array.isArray( c ) && Number.isInteger( c[ 0 ] ) && Number.isInteger( c[ 1 ] ) ) ) return false;
	if ( new Set( t.path.map( String ) ).size !== t.path.length ) return false;
	return t.path.every( ( c, i ) => adjacent( c, at( t.path, i + 1 ) ) ) && isStraight( t.path, 0 );

}

// El editor usa casillas 0..COLS; en el mundo el circuito queda centrado.
export const worldPath = ( track ) => track.id === 'default' ? track.path
	: track.path.map( ( [ x, z ] ) => [ x - ( COLS >> 1 ), z - ( ROWS >> 1 ) ] );

// Traduce el anillo a piezas con la orientación que usa el kit.
export function cellsFromPath( path ) {

	return path.map( ( [ x, z ], i ) => {

		const [ dx, dz ] = direction( path, i );

		if ( isStraight( path, i ) ) {

			const orient = dz > 0 ? 0 : dx > 0 ? 16 : dz < 0 ? 10 : 22;
			return [ x, z, i === 0 ? 'track-finish' : 'track-straight', orient ];

		}

		const [ px, pz ] = direction( path, i - 1 );
		const sx = dx - px, sz = dz - pz; // lados abiertos de la curva
		return [ x, z, 'track-corner', sz > 0 ? ( sx < 0 ? 0 : 16 ) : ( sx > 0 ? 10 : 22 ) ];

	} );

}

// Lugar de salida: `side` es la distancia al centro y `back`, la fila (negativa, más atrás).
export function startPose( path, side = 0, back = 0 ) {

	const [ x, z ] = center( path[ 0 ] );
	const [ dx, dz ] = direction( path, 0 );
	return { x: x + dx * ( 1.25 + back ) + dz * side, z: z + dz * ( 1.25 + back ) - dx * side, angle: Math.atan2( dx, dz ) };

}

export function menuPose( path ) {

	const pose = startPose( path );
	if ( ! isStraight( path, 1 ) ) return pose;
	const [ dx, dz ] = direction( path, 0 );
	return { x: pose.x + dx * 7, z: pose.z + dz * 7, angle: pose.angle };

}

// Dibujo del circuito visto desde arriba (solo números, seguro como HTML).
export function trackSvg( path, { closed = true, box = null } = {} ) {

	const xs = path.map( ( c ) => c[ 0 ] ), zs = path.map( ( c ) => c[ 1 ] );
	const [ x0, z0, w, h ] = box ?? [ Math.min( ...xs ), Math.min( ...zs ), Math.max( ...xs ) - Math.min( ...xs ) + 1, Math.max( ...zs ) - Math.min( ...zs ) + 1 ];
	const points = path.map( ( [ x, z ] ) => `${ x + 0.5 },${ z + 0.5 }` ).join( ' ' );
	const shape = closed ? 'polygon' : 'polyline';
	const line = ( color, width ) => `<${ shape } points="${ points }" fill="none" stroke="${ color }" stroke-width="${ width }" stroke-linejoin="round" stroke-linecap="round"/>`;

	let mark = '';
	if ( closed ) {

		const [ dx, dz ] = direction( path, 0 );
		const angle = Math.atan2( dz, dx ) * 180 / Math.PI;
		mark = `<g transform="translate(${ path[ 0 ][ 0 ] + 0.5 } ${ path[ 0 ][ 1 ] + 0.5 }) rotate(${ angle })"><path d="M-.18-.31V.31" stroke="#ff5b3a" stroke-width=".2"/><path d="M.05-.2.32 0 .05.2z" fill="#fff"/></g>`;

	} else if ( path.length ) {

		mark = `<circle cx="${ path[ 0 ][ 0 ] + 0.5 }" cy="${ path[ 0 ][ 1 ] + 0.5 }" r=".2" fill="#fff"/>`;

	}

	return { viewBox: `${ x0 } ${ z0 } ${ w } ${ h }`, content: path.length ? line( '#fff', 0.84 ) + line( '#ffc83d', 0.74 ) + line( '#3a3b41', 0.62 ) + mark : '' };

}
