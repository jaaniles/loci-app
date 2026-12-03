interface MapMaterialBoard {
  outline: Point[];
  tint: string;
  clearLimbo?: boolean;
}

interface MapMaterialScene {
  camera: Camera;
  viewport: Point;
  width: number;
  height: number;
  boards: MapMaterialBoard[];
  radius: number;
  safeRadius: number;
}

const matDepth = 18;
const matBevel = 5;
const shadowSpread = 16;

function materialColor(hex: string): [number, number, number] {
  const rgb = Number.parseInt(hex.slice(1), 16);
  return [(rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255];
}

function materialRoundRect({ x, y, width, height }: LinkRect, radius: number): Point[] {
  return [
    { x: x + width - radius, y: y + radius }, { x: x + width - radius, y: y + height - radius },
    { x: x + radius, y: y + height - radius }, { x: x + radius, y: y + radius },
  ].flatMap((center, corner) => Array.from({ length: 6 }, (_, step) => {
    const angle = (corner - 1 + step / 5) * Math.PI / 2;
    return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) };
  }));
}

function materialMesh(outline: Point[]) {
  const walls: number[] = [];
  const bevels: number[] = [];
  const faces: number[] = [];
  const shadow: number[] = [];
  const up = [0, 0, 1];
  const normals = outline.map((a, index) => {
    const b = outline[(index + 1) % outline.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.y - a.y) / length, y: (a.x - b.x) / length };
  });
  const offsets = normals.map((normal, index) => {
    const previous = normals[(index + outline.length - 1) % outline.length];
    const scale = 1 / Math.max(0.6, 1 + previous.x * normal.x + previous.y * normal.y);
    return { x: (previous.x + normal.x) * scale, y: (previous.y + normal.y) * scale };
  });
  const offset = (amount: number) => outline.map((point, index) => ({
    x: point.x + offsets[index].x * amount, y: point.y + offsets[index].y * amount,
  }));
  const inner = offset(-matBevel);
  const shoulder = offset(-matBevel * 0.38);
  const penumbra = offset(shadowSpread);
  const vertex = (point: Point, z: number, normal: number[], opacity = 1) => [point.x, point.y, z, ...normal, opacity];
  const quad = (into: number[], a: number[], b: number[], c: number[], d: number[]) => into.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (const [index, a] of outline.entries()) {
    const next = (index + 1) % outline.length;
    const b = outline[next];
    const { x, y } = normals[index];
    const wall = [x, y, 0];
    const bevel = [x * 0.56, y * 0.56, 0.83];
    quad(walls, vertex(a, -matBevel, wall), vertex(b, -matBevel, wall),
      vertex(b, -matDepth, wall), vertex(a, -matDepth, wall));
    quad(bevels, vertex(inner[index], 0, up), vertex(inner[next], 0, up),
      vertex(shoulder[next], -matBevel * 0.30, bevel), vertex(shoulder[index], -matBevel * 0.30, bevel));
    quad(bevels, vertex(shoulder[index], -matBevel * 0.30, bevel), vertex(shoulder[next], -matBevel * 0.30, bevel),
      vertex(b, -matBevel, wall), vertex(a, -matBevel, wall));
    quad(shadow, vertex(a, -matDepth, up, 0.42), vertex(b, -matDepth, up, 0.42),
      vertex(penumbra[next], -matDepth, up, 0), vertex(penumbra[index], -matDepth, up, 0));
    if (index > 0 && index + 1 < outline.length) {
      faces.push(...vertex(inner[0], 0, up), ...vertex(inner[index], 0, up), ...vertex(inner[next], 0, up));
      shadow.push(...vertex(outline[0], -matDepth, up, 0.42), ...vertex(a, -matDepth, up, 0.42),
        ...vertex(b, -matDepth, up, 0.42));
    }
  }
  return {
    surface: new Float32Array([...walls, ...bevels, ...faces]),
    shadow: new Float32Array(shadow),
    bounds: pointEnvelope(outline),
  };
}

function createMapMaterialRenderer(canvas: HTMLCanvasElement, ground: string) {
  const context = canvas.getContext("webgl2", { alpha: false, antialias: true, depth: false });
  if (!context) return;
  const gl = context;
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  const layout = gl.createVertexArray();
  if (!program || !buffer || !layout) throw new Error("Could not allocate map materials.");

  function compile(type: number, source: string): WebGLShader {
    const shader = gl.createShader(type);
    if (!shader) throw new Error("Could not allocate a map material shader.");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const details = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(details ?? "Could not compile a map material shader.");
    }
    return shader;
  }

  const lighting = "const vec3 lightAxis = vec3(-0.49, -0.58, 0.96);";
  const vertex = compile(gl.VERTEX_SHADER, `#version 300 es
    layout(location = 0) in vec3 position;
    layout(location = 1) in vec3 normal;
    layout(location = 2) in float opacity;
    uniform vec2 viewport;
    uniform vec2 camera;
    uniform float scale;
    uniform int pass;
    ${lighting}
    out vec2 point;
    out vec2 projected;
    out vec3 surfaceNormal;
    out float alpha;
    void main() {
      point = position.xy;
      projected = point - position.z * vec2(0.22, 0.57);
      if (pass == 1) projected += position.z * 0.28 * lightAxis.xy / lightAxis.z;
      vec2 screen = camera + scale * projected;
      gl_Position = vec4(screen / viewport * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
      surfaceNormal = normal;
      alpha = opacity;
    }`);
  const fragment = compile(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float;
    precision highp int;
    uniform vec3 pigment;
    uniform vec4 boardBounds;
    uniform float limbo;
    uniform float clearance;
    uniform int pass;
    ${lighting}
    in vec2 point;
    in vec2 projected;
    in vec3 surfaceNormal;
    in float alpha;
    out vec4 pixel;

    void main() {
      if (dot(projected, projected) < clearance * clearance) discard;
      if (pass == 1) {
        pixel = vec4(0.025, 0.02, 0.018, alpha);
        return;
      }
      vec3 light = normalize(lightAxis);
      if (pass == 0) {
        vec3 table = pigment;
        float radial = length(point);
        float d = limbo - radial;
        float side = dot(point / max(radial, 1.0), light.xy);
        if (d > 0.0) {
          table = table * 0.68 + vec3(0.017, 0.022, 0.023);
          table -= (0.019 + 0.020 * side) * exp(-d * 0.08);
        }
        table += (0.040 - 0.032 * side) * (1.0 - smoothstep(0.0, 3.4, abs(d + 2.0)));
        pixel = vec4(table, 1.0);
        return;
      }
      // A broad satin reflection gives depth to a smooth face. The bevel catches it at a steeper angle.
      vec2 position = (point - boardBounds.xy) / boardBounds.zw;
      vec2 offCenter = (position - vec2(0.23, 0.17)) * vec2(0.83, 1.16);
      float reflection = exp(-dot(offCenter, offCenter) * 1.48);
      vec3 normal = normalize(surfaceNormal);
      float diffuse = max(0.0, dot(light, normal));
      float sheen = pow(max(0.0, dot(normal, normalize(light + vec3(0, 0, 1)))), 17.0);
      vec3 mat = pigment * (0.50 + 0.56 * diffuse + 0.045 * reflection)
        + vec3(sheen * (0.012 + 0.014 * reflection));
      pixel = vec4(mat, 1.0);
    }`);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? "Could not link the map material shaders.");
  }
  gl.useProgram(program);
  gl.bindVertexArray(layout);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (const [attribute, size, offset] of [[0, 3, 0], [1, 3, 12], [2, 1, 24]]) {
    gl.enableVertexAttribArray(attribute);
    gl.vertexAttribPointer(attribute, size, gl.FLOAT, false, 28, offset);
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  const uniforms = {
    viewport: gl.getUniformLocation(program, "viewport"), camera: gl.getUniformLocation(program, "camera"),
    scale: gl.getUniformLocation(program, "scale"), pigment: gl.getUniformLocation(program, "pigment"),
    boardBounds: gl.getUniformLocation(program, "boardBounds"), pass: gl.getUniformLocation(program, "pass"),
    limbo: gl.getUniformLocation(program, "limbo"), clearance: gl.getUniformLocation(program, "clearance"),
  };
  const table = materialColor(ground);
  const meshes = new WeakMap<Point[], ReturnType<typeof materialMesh>>();
  let lastFrame: { geometry: number[]; boards: MapMaterialBoard[] } | undefined;
  const triangles = (data: Float32Array) => {
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, data.length / 7);
  };

  function draw({ camera, viewport, width, height, boards, radius, safeRadius }: MapMaterialScene): void {
    if (!width || !height) return;
    const geometry = [camera.x, camera.y, camera.scale, viewport.x, viewport.y, width, height, radius, safeRadius];
    if (lastFrame?.geometry.every((value, index) => value === geometry[index])
      && lastFrame.boards.length === boards.length
      && lastFrame.boards.every((board, index) => {
        const next = boards[index];
        return board.outline === next.outline && board.tint === next.tint && board.clearLimbo === next.clearLimbo;
      })) return;
    lastFrame = { geometry, boards };
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    gl.viewport(0, 0, width, height);
    gl.uniform2f(uniforms.viewport, viewport.x, viewport.y);
    gl.uniform2f(uniforms.camera, camera.x, camera.y);
    gl.uniform1f(uniforms.scale, camera.scale);
    gl.uniform1f(uniforms.limbo, radius);
    const top = worldPoint(camera, { x: -1, y: -1 });
    const bottom = worldPoint(camera, { x: viewport.x + 1, y: viewport.y + 1 });
    gl.uniform1f(uniforms.clearance, 0);
    gl.uniform3f(uniforms.pigment, ...table);
    gl.uniform1i(uniforms.pass, 0);
    const a = [top.x, top.y, 0, 0, 0, 1, 1];
    const b = [bottom.x, top.y, 0, 0, 0, 1, 1];
    const c = [bottom.x, bottom.y, 0, 0, 0, 1, 1];
    const d = [top.x, bottom.y, 0, 0, 0, 1, 1];
    triangles(new Float32Array([...a, ...b, ...c, ...a, ...c, ...d]));
    const visible = boards.flatMap(board => {
      let mesh = meshes.get(board.outline);
      if (!mesh) {
        mesh = materialMesh(board.outline);
        meshes.set(board.outline, mesh);
      }
      const { x, y, width, height } = mesh.bounds;
      const margin = matDepth * 2 + shadowSpread;
      return x + width + margin < top.x || y + height + margin < top.y
        || x - margin > bottom.x || y - margin > bottom.y ? [] : [{ board, mesh }];
    });
    gl.uniform1i(uniforms.pass, 1);
    for (const { board, mesh } of visible) {
      gl.uniform1f(uniforms.clearance, board.clearLimbo ? safeRadius : 0);
      triangles(mesh.shadow);
    }
    gl.uniform1i(uniforms.pass, 2);
    for (const { board, mesh } of visible) {
      gl.uniform1f(uniforms.clearance, board.clearLimbo ? safeRadius : 0);
      gl.uniform3f(uniforms.pigment, ...materialColor(board.tint));
      const { x, y, width, height } = mesh.bounds;
      gl.uniform4f(uniforms.boardBounds, x, y, width, height);
      triangles(mesh.surface);
    }
  }

  return { draw };
}
