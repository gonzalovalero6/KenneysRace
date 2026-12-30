import { COLS, ROWS, MIN_CELLS, adjacent, isStraight, trackSvg } from './Circuit.js';

const same = ( a, b ) => a[ 0 ] === b[ 0 ] && a[ 1 ] === b[ 1 ];

// Se dibuja la pista arrastrando el dedo por la cuadrícula hasta volver al inicio.
export class Editor {

	constructor( svg, onChange ) {

		this.svg = svg;
		this.onChange = onChange;
		this.path = [];
		this.closed = false;
		this.message = '';

		let pointer = null;

		svg.addEventListener( 'pointerdown', ( e ) => {

			const cell = this.cellAt( e );
			this.message = '';

			if ( this.closed ) { this.moveFinish( cell ); return; }

			pointer = e.pointerId;
			svg.setPointerCapture( pointer );
			const i = this.path.findIndex( ( c ) => same( c, cell ) );

			if ( ! this.path.length ) this.path = [ cell ];
			else if ( i === 0 && this.path.length >= MIN_CELLS ) this.walk( cell );
			else if ( i >= 0 ) this.path.length = i + 1; // retoma desde ahí
			else this.walk( cell );
			this.draw();

		} );

		svg.addEventListener( 'pointermove', ( e ) => {

			if ( e.pointerId !== pointer || this.closed ) return;
			const before = this.path.length;
			this.walk( this.cellAt( e ) );
			if ( this.closed || before !== this.path.length || this.message ) this.draw();

		} );

		const end = ( e ) => { if ( e.pointerId === pointer ) pointer = null; };
		svg.addEventListener( 'pointerup', end );
		svg.addEventListener( 'pointercancel', end );

	}

	open( path, closed ) {

		this.path = path.map( ( c ) => [ ...c ] );
		this.closed = closed;
		this.message = '';
		this.draw();

	}

	cellAt( e ) {

		const p = new DOMPoint( e.clientX, e.clientY ).matrixTransform( this.svg.getScreenCTM().inverse() );
		return [ Math.max( 0, Math.min( COLS - 1, Math.floor( p.x ) ) ), Math.max( 0, Math.min( ROWS - 1, Math.floor( p.y ) ) ) ];

	}

	// Avanza casilla a casilla hacia el dedo, aunque se mueva rápido.
	walk( target ) {

		for ( let guard = 0; guard < COLS + ROWS && ! this.closed; guard ++ ) {

			const last = this.path[ this.path.length - 1 ];
			const dx = target[ 0 ] - last[ 0 ], dz = target[ 1 ] - last[ 1 ];
			if ( ! dx && ! dz ) return;
			const stepX = [ last[ 0 ] + Math.sign( dx ), last[ 1 ] ], stepZ = [ last[ 0 ], last[ 1 ] + Math.sign( dz ) ];
			const options = Math.abs( dx ) >= Math.abs( dz ) ? [ dx && stepX, dz && stepZ ] : [ dz && stepZ, dx && stepX ];
			if ( ! options.some( ( cell ) => cell && this.add( cell ) ) ) return;

		}

	}

	add( cell ) {

		const { path } = this;
		if ( path.length > 1 && same( cell, path[ path.length - 2 ] ) ) { path.pop(); return true; }

		if ( same( cell, path[ 0 ] ) && path.length >= MIN_CELLS ) return this.close();
		if ( path.some( ( c ) => same( c, cell ) ) ) return false;
		path.push( cell );
		return true;

	}

	close() {

		const { path } = this;
		if ( ! adjacent( path[ 0 ], path[ path.length - 1 ] ) ) return false;
		const start = path.findIndex( ( c, i ) => isStraight( path, i ) );

		if ( start < 0 ) {

			this.message = 'Falta al menos una recta para poner la meta';
			return false;

		}

		this.path = [ ...path.slice( start ), ...path.slice( 0, start ) ];
		this.closed = true;
		return true;

	}

	moveFinish( cell ) {

		const i = this.path.findIndex( ( c ) => same( c, cell ) );
		if ( i < 0 ) return;
		if ( isStraight( this.path, i ) ) this.path = [ ...this.path.slice( i ), ...this.path.slice( 0, i ) ];
		else this.message = 'La meta solo puede ir en una recta';
		this.draw();

	}

	reverse() {

		this.path = [ this.path[ 0 ], ...this.path.slice( 1 ).reverse() ];
		this.draw();

	}

	undo() {

		if ( this.closed ) this.closed = false;
		else this.path.pop();
		this.message = '';
		this.draw();

	}

	clear() {

		this.open( [], false );

	}

	draw() {

		let grid = '';
		for ( let x = 0; x < COLS; x ++ ) for ( let z = 0; z < ROWS; z ++ ) grid += `<rect x="${ x + 0.04 }" y="${ z + 0.04 }" width=".92" height=".92" rx=".14" fill="#46a37d"/>`;
		const box = [ 0, 0, COLS, ROWS ];
		const { viewBox, content } = trackSvg( this.path, { closed: this.closed, box } );
		this.svg.setAttribute( 'viewBox', viewBox );
		this.svg.innerHTML = grid + content;
		this.onChange( this );

	}

}
