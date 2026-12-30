import { CELL, trackSvg } from './Circuit.js';

const TURN = Math.SQRT1_2;

// Mapa del circuito durante la carrera. Va girado 45°, igual que la cámara: lo que
// en la pantalla queda arriba, en el mapa también.
export class Minimap {

	constructor( svg ) {

		this.svg = svg;
		this.dots = [];

	}

	// cars: [ { color } ], con el jugador primero.
	setup( path, cars ) {

		const across = path.map( ( [ x, z ] ) => ( x - z ) * TURN ), down = path.map( ( [ x, z ] ) => ( x + z + 1 ) * TURN );
		const x0 = Math.min( ...across ) - 0.8, y0 = Math.min( ...down ) - 0.8;
		const width = Math.max( ...across ) + 0.8 - x0, height = Math.max( ...down ) + 0.8 - y0;
		const unit = Math.max( width, height ) / 10; // los puntos miden igual en pantalla en cualquier pista
		this.svg.setAttribute( 'viewBox', `${ x0 } ${ y0 } ${ width } ${ height }` );
		this.svg.innerHTML = `<g transform="rotate(45)">${ trackSvg( path ).content }</g>`;

		// El jugador se agrega al final para que quede encima.
		this.dots = cars.map( ( { color }, i ) => {

			const dot = document.createElementNS( 'http://www.w3.org/2000/svg', 'circle' );
			dot.setAttribute( 'r', unit * ( i === 0 ? 0.5 : 0.4 ) );
			dot.setAttribute( 'fill', color );
			dot.setAttribute( 'stroke', i === 0 ? '#fff' : '#101211' );
			dot.setAttribute( 'stroke-width', unit * ( i === 0 ? 0.2 : 0.13 ) );
			return dot;

		} );
		this.svg.append( ...[ ...this.dots ].reverse() );

	}

	update( positions ) {

		positions.forEach( ( { x, z }, i ) => {

			this.dots[ i ].setAttribute( 'cx', ( x - z ) / CELL * TURN );
			this.dots[ i ].setAttribute( 'cy', ( x + z ) / CELL * TURN );

		} );

	}

}
