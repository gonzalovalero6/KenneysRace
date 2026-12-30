// Se maneja solo con izquierda y derecha: se mantiene apretado el lado de la
// pantalla hacia el que se quiere girar. En computadora, las flechas o A y D.
export class Controls {

	constructor( zone, left, right ) {

		this.keys = {};
		this.pointers = new Map(); // dedo → -1 o 1, en el orden en que tocaron
		this.left = left;
		this.right = right;

		window.addEventListener( 'keydown', ( e ) => { this.keys[ e.code ] = true; } );
		window.addEventListener( 'keyup', ( e ) => { this.keys[ e.code ] = false; } );
		window.addEventListener( 'blur', () => this.release() );

		const side = ( e ) => { this.pointers.set( e.pointerId, e.clientX < window.innerWidth / 2 ? - 1 : 1 ); this.draw(); };
		const end = ( e ) => { this.pointers.delete( e.pointerId ); this.draw(); };

		zone.addEventListener( 'pointerdown', ( e ) => { zone.setPointerCapture( e.pointerId ); side( e ); } );
		zone.addEventListener( 'pointermove', ( e ) => { if ( this.pointers.has( e.pointerId ) ) side( e ); } );
		zone.addEventListener( 'pointerup', end );
		zone.addEventListener( 'pointercancel', end );

	}

	// Con dos dedos manda el último que tocó; al levantarlo, vuelve a mandar el otro.
	get touch() { return [ ...this.pointers.values() ].at( - 1 ) ?? 0; }

	draw() {

		this.left.classList.toggle( 'on', this.touch < 0 );
		this.right.classList.toggle( 'on', this.touch > 0 );

	}

	release() {

		this.pointers.clear();
		this.keys = {};
		this.draw();

	}

	// -1 izquierda, 1 derecha
	read() {

		if ( this.touch ) return this.touch;
		const k = this.keys;
		return ( k.KeyD || k.ArrowRight ? 1 : 0 ) - ( k.KeyA || k.ArrowLeft ? 1 : 0 );

	}

}
