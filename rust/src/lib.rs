//! First port boundary: all scene loading, drawing, camera and collision live in Rust.
//! JS only owns DOM, browser input/fetch and requestAnimationFrame.
use glam::{Mat4, Vec3};
use serde::Deserialize;
use wasm_bindgen::{prelude::*, JsCast};
use web_sys::{
    HtmlCanvasElement, WebGl2RenderingContext as Gl, WebGlFramebuffer, WebGlProgram, WebGlTexture,
    WebGlVertexArrayObject,
};

#[derive(Deserialize, Clone)]
pub struct Spawn {
    pub pos: [f32; 3],
    pub yaw_deg: f32,
}
#[derive(Deserialize, Clone)]
pub struct Light {
    pub pos: [f32; 3],
    pub color: [f32; 3],
    pub intensity: f32,
    pub range: f32,
    #[serde(default, deserialize_with = "read_flicker")]
    pub flicker: f32,
}
fn read_flicker<'de, D: serde::Deserializer<'de>>(d: D) -> Result<f32, D::Error> {
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum Value {
        Flag(bool),
        Amount(f32),
    }
    Ok(match Value::deserialize(d)? {
        Value::Flag(true) => 0.12,
        Value::Flag(false) => 0.0,
        Value::Amount(v) => v,
    })
}
#[derive(Deserialize, Clone)]
pub struct Scene {
    pub lightmap_scale: f32,
    pub spawn: Spawn,
    pub eye_height: f32,
    pub walkable: Vec<[f32; 4]>,
    pub blockers: Vec<[f32; 4]>,
    pub lights: Vec<Light>,
}

fn allowed(p: Vec3, scene: &Scene) -> bool {
    const R: f32 = 0.23;
    scene
        .walkable
        .iter()
        .any(|r| p.x >= r[0] + R && p.x <= r[2] - R && p.z >= r[1] + R && p.z <= r[3] - R)
        && !scene
            .blockers
            .iter()
            .any(|r| p.x > r[0] - R && p.x < r[2] + R && p.z > r[1] - R && p.z < r[3] + R)
}
fn move_camera(pos: &mut Vec3, yaw: f32, forward: f32, strafe: f32, dt: f32, scene: &Scene) {
    let input = glam::Vec2::new(strafe, forward).clamp_length_max(1.0);
    // Substeps plus independent axes prevent tunnelling and allow wall sliding.
    let delta = (Vec3::new(yaw.cos(), 0., -yaw.sin()) * input.x
        + Vec3::new(-yaw.sin(), 0., -yaw.cos()) * input.y)
        * dt.clamp(0., 0.05)
        * 2.0;
    let steps = (delta.length() / 0.04).ceil().max(1.) as usize;
    for _ in 0..steps {
        let d = delta / steps as f32;
        let x = *pos + Vec3::new(d.x, 0., 0.);
        if allowed(x, scene) {
            pos.x = x.x;
        }
        let z = *pos + Vec3::new(0., 0., d.z);
        if allowed(z, scene) {
            pos.z = z.z;
        }
    }
}
fn err(s: impl ToString) -> JsValue {
    JsValue::from_str(&s.to_string())
}
fn shader(gl: &Gl, kind: u32, source: &str) -> Result<web_sys::WebGlShader, JsValue> {
    let shader = gl
        .create_shader(kind)
        .ok_or_else(|| err("Не удалось создать шейдер"))?;
    gl.shader_source(&shader, source);
    gl.compile_shader(&shader);
    if !gl
        .get_shader_parameter(&shader, Gl::COMPILE_STATUS)
        .as_bool()
        .unwrap_or(false)
    {
        return Err(err(gl.get_shader_info_log(&shader).unwrap_or_default()));
    }
    Ok(shader)
}
fn program(gl: &Gl, vs: &str, fs: &str) -> Result<WebGlProgram, JsValue> {
    let p = gl
        .create_program()
        .ok_or_else(|| err("Не удалось создать программу"))?;
    let v = shader(gl, Gl::VERTEX_SHADER, vs)?;
    let f = shader(gl, Gl::FRAGMENT_SHADER, fs)?;
    gl.attach_shader(&p, &v);
    gl.attach_shader(&p, &f);
    gl.link_program(&p);
    gl.delete_shader(Some(&v));
    gl.delete_shader(Some(&f));
    if !gl
        .get_program_parameter(&p, Gl::LINK_STATUS)
        .as_bool()
        .unwrap_or(false)
    {
        return Err(err(gl.get_program_info_log(&p).unwrap_or_default()));
    }
    Ok(p)
}
fn mat(gl: &Gl, p: &WebGlProgram, k: &str, m: Mat4) {
    gl.uniform_matrix4fv_with_f32_array(
        gl.get_uniform_location(p, k).as_ref(),
        false,
        &m.to_cols_array(),
    );
}
fn v3(gl: &Gl, p: &WebGlProgram, k: &str, v: Vec3) {
    gl.uniform3fv_with_f32_array(gl.get_uniform_location(p, k).as_ref(), &v.to_array());
}
fn f1(gl: &Gl, p: &WebGlProgram, k: &str, v: f32) {
    gl.uniform1f(gl.get_uniform_location(p, k).as_ref(), v);
}
fn tex(gl: &Gl, width: i32, height: i32, data: &[u8]) -> Result<WebGlTexture, JsValue> {
    let t = gl
        .create_texture()
        .ok_or_else(|| err("Не хватило памяти для текстуры"))?;
    gl.bind_texture(Gl::TEXTURE_2D, Some(&t));
    gl.tex_image_2d_with_i32_and_i32_and_i32_and_format_and_type_and_opt_u8_array(
        Gl::TEXTURE_2D,
        0,
        Gl::RGBA as i32,
        width,
        height,
        0,
        Gl::RGBA,
        Gl::UNSIGNED_BYTE,
        Some(data),
    )?;
    gl.generate_mipmap(Gl::TEXTURE_2D);
    gl.tex_parameteri(
        Gl::TEXTURE_2D,
        Gl::TEXTURE_MIN_FILTER,
        Gl::LINEAR_MIPMAP_LINEAR as i32,
    );
    gl.tex_parameteri(Gl::TEXTURE_2D, Gl::TEXTURE_MAG_FILTER, Gl::LINEAR as i32);
    gl.tex_parameteri(Gl::TEXTURE_2D, Gl::TEXTURE_WRAP_S, Gl::REPEAT as i32);
    gl.tex_parameteri(Gl::TEXTURE_2D, Gl::TEXTURE_WRAP_T, Gl::REPEAT as i32);
    Ok(t)
}
fn image_tex(gl: &Gl, bytes: &[u8]) -> Result<WebGlTexture, JsValue> {
    let im = image::load_from_memory(bytes).map_err(err)?.to_rgba8();
    tex(gl, im.width() as i32, im.height() as i32, im.as_raw())
}
struct Material {
    base: Option<usize>,
    normal: Option<usize>,
    emission: Option<usize>,
    specular: f32,
    mr: Option<usize>,
    color: [f32; 4],
    emissive: Vec3,
    metal: f32,
    rough: f32,
    normal_scale: f32,
    double_sided: bool,
}
struct Mesh {
    vao: WebGlVertexArrayObject,
    vbo: web_sys::WebGlBuffer,
    ebo: web_sys::WebGlBuffer,
    count: i32,
    model: Mat4,
    material: usize,
}
#[wasm_bindgen]
pub struct Renderer {
    gl: Gl,
    canvas: HtmlCanvasElement,
    main: WebGlProgram,
    depth: WebGlProgram,
    meshes: Vec<Mesh>,
    materials: Vec<Material>,
    textures: Vec<WebGlTexture>,
    white: WebGlTexture,
    flat: WebGlTexture,
    lightmap: WebGlTexture,
    shadow: WebGlTexture,
    fbo: WebGlFramebuffer,
    scene: Scene,
    pos: Vec3,
    yaw: f32,
    pitch: f32,
    frames: u32,
}

#[wasm_bindgen]
impl Renderer {
    #[wasm_bindgen(constructor)]
    pub fn new(
        canvas: HtmlCanvasElement,
        model: &[u8],
        lightmap: &[u8],
        config: &str,
    ) -> Result<Renderer, JsValue> {
        let scene: Scene = serde_json::from_str(config).map_err(err)?;
        if !scene.lightmap_scale.is_finite() || scene.walkable.is_empty() {
            return Err(err("Неверная конфигурация сцены"));
        }
        let gl:Gl=canvas.get_context("webgl2")?.ok_or_else(||err("Для 3D нужен WebGL2. Обновите браузер или Android System WebView и включите аппаратное ускорение."))?.dyn_into()?;
        let main = program(&gl, include_str!("scene.vert"), include_str!("scene.frag"))?;
        let depth = program(
            &gl,
            include_str!("shadow.vert"),
            "#version 300 es\nprecision highp float; void main() {}",
        )?;
        let doc = gltf::Gltf::from_slice(model).map_err(err)?;
        let blob = doc
            .blob
            .as_ref()
            .ok_or_else(|| err("Сцена должна быть GLB со встроенными данными"))?;
        let mut textures = Vec::new();
        for image in doc.images() {
            match image.source() {
                gltf::image::Source::View { view, .. } => {
                    let start = view.offset();
                    let end = start + view.length();
                    let data = blob
                        .get(start..end)
                        .ok_or_else(|| err("Неверный диапазон текстуры"))?;
                    textures.push(image_tex(&gl, data)?);
                }
                _ => return Err(err("Нужны встроенные текстуры GLB")),
            }
        }
        let tex_index = |t: gltf::texture::Texture| t.source().index();
        let mut materials: Vec<_> = doc
            .materials()
            .map(|m| {
                let p = m.pbr_metallic_roughness();
                Material {
                    base: p.base_color_texture().map(|t| tex_index(t.texture())),
                    normal: m.normal_texture().map(|t| tex_index(t.texture())),
                    mr: p
                        .metallic_roughness_texture()
                        .map(|t| tex_index(t.texture())),
                    color: p.base_color_factor(),
                    emissive: Vec3::from_array(m.emissive_factor())
                        * m.emissive_strength().unwrap_or(1.),
                    emission: m.emissive_texture().map(|t| tex_index(t.texture())),
                    specular: m.specular().map_or(1., |s| s.specular_factor()),
                    metal: p.metallic_factor(),
                    rough: p.roughness_factor(),
                    normal_scale: m.normal_texture().map_or(1., |n| n.scale()),
                    double_sided: m.double_sided(),
                }
            })
            .collect();
        let default = materials.len();
        materials.push(Material {
            base: None,
            normal: None,
            mr: None,
            color: [0.6, 0.6, 0.6, 1.],
            emissive: Vec3::ZERO,
            emission: None,
            specular: 1.,
            metal: 0.,
            rough: 0.8,
            normal_scale: 1.,
            double_sided: false,
        });
        let mut meshes = Vec::new();
        fn visit(
            node: gltf::Node,
            parent: Mat4,
            gl: &Gl,
            blob: &[u8],
            meshes: &mut Vec<Mesh>,
            default: usize,
        ) -> Result<(), JsValue> {
            let model = parent * Mat4::from_cols_array_2d(&node.transform().matrix());
            if let Some(mesh) = node.mesh() {
                for prim in mesh.primitives() {
                    if prim.mode() != gltf::mesh::Mode::Triangles {
                        continue;
                    }
                    let r = prim.reader(|_| Some(blob));
                    let positions: Vec<_> = r
                        .read_positions()
                        .ok_or_else(|| err("В модели нет координат"))?
                        .collect();
                    let normals: Vec<_> = r
                        .read_normals()
                        .map(|n| n.collect())
                        .unwrap_or_else(|| vec![[0., 1., 0.]; positions.len()]);
                    let uv: Vec<_> = r
                        .read_tex_coords(0)
                        .map(|t| t.into_f32().collect())
                        .unwrap_or_else(|| vec![[0., 0.]; positions.len()]);
                    let uv1: Vec<_> = r
                        .read_tex_coords(1)
                        .map(|t| t.into_f32().collect())
                        .unwrap_or_else(|| uv.clone());
                    let indices: Vec<u32> = r
                        .read_indices()
                        .map(|i| i.into_u32().collect())
                        .unwrap_or_else(|| (0..positions.len() as u32).collect());
                    let mut data = Vec::with_capacity(positions.len() * 10);
                    for i in 0..positions.len() {
                        data.extend_from_slice(&positions[i]);
                        data.extend_from_slice(&normals[i]);
                        data.extend_from_slice(&uv[i]);
                        data.extend_from_slice(&uv1[i]);
                    }
                    let vao = gl
                        .create_vertex_array()
                        .ok_or_else(|| err("Нет памяти GPU"))?;
                    gl.bind_vertex_array(Some(&vao));
                    let vbo = gl.create_buffer().ok_or_else(|| err("Нет памяти GPU"))?;
                    gl.bind_buffer(Gl::ARRAY_BUFFER, Some(&vbo));
                    // Typed-array views are only alive across these non-allocating WebGL upload calls.
                    unsafe {
                        gl.buffer_data_with_array_buffer_view(
                            Gl::ARRAY_BUFFER,
                            &js_sys::Float32Array::view(&data),
                            Gl::STATIC_DRAW,
                        );
                    }
                    for (loc, size, offset) in [(0, 3, 0), (1, 3, 12), (2, 2, 24), (3, 2, 32)] {
                        gl.enable_vertex_attrib_array(loc);
                        gl.vertex_attrib_pointer_with_i32(loc, size, Gl::FLOAT, false, 40, offset);
                    }
                    let ebo = gl.create_buffer().ok_or_else(|| err("Нет памяти GPU"))?;
                    gl.bind_buffer(Gl::ELEMENT_ARRAY_BUFFER, Some(&ebo));
                    unsafe {
                        gl.buffer_data_with_array_buffer_view(
                            Gl::ELEMENT_ARRAY_BUFFER,
                            &js_sys::Uint32Array::view(&indices),
                            Gl::STATIC_DRAW,
                        );
                    }
                    meshes.push(Mesh {
                        vao,
                        vbo,
                        ebo,
                        count: indices.len() as i32,
                        model,
                        material: prim.material().index().unwrap_or(default),
                    });
                }
            }
            for child in node.children() {
                visit(child, model, gl, blob, meshes, default)?;
            }
            Ok(())
        }
        let root = doc
            .default_scene()
            .or_else(|| doc.scenes().next())
            .ok_or_else(|| err("В GLB нет сцены"))?;
        for node in root.nodes() {
            visit(node, Mat4::IDENTITY, &gl, blob, &mut meshes, default)?;
        }
        let white = tex(&gl, 1, 1, &[255, 255, 255, 255])?;
        let flat = tex(&gl, 1, 1, &[128, 128, 255, 255])?;
        let lightmap = image_tex(&gl, lightmap)?;
        gl.bind_texture(Gl::TEXTURE_2D, Some(&lightmap));
        gl.tex_parameteri(Gl::TEXTURE_2D, Gl::TEXTURE_WRAP_S, Gl::CLAMP_TO_EDGE as i32);
        gl.tex_parameteri(Gl::TEXTURE_2D, Gl::TEXTURE_WRAP_T, Gl::CLAMP_TO_EDGE as i32);
        let shadow = gl
            .create_texture()
            .ok_or_else(|| err("Нет памяти для теней"))?;
        gl.bind_texture(Gl::TEXTURE_2D, Some(&shadow));
        gl.tex_image_2d_with_i32_and_i32_and_i32_and_format_and_type_and_opt_u8_array(
            Gl::TEXTURE_2D,
            0,
            Gl::DEPTH_COMPONENT24 as i32,
            1024,
            1024,
            0,
            Gl::DEPTH_COMPONENT,
            Gl::UNSIGNED_INT,
            None,
        )?;
        for p in [Gl::TEXTURE_MIN_FILTER, Gl::TEXTURE_MAG_FILTER] {
            gl.tex_parameteri(Gl::TEXTURE_2D, p, Gl::NEAREST as i32);
        }
        for p in [Gl::TEXTURE_WRAP_S, Gl::TEXTURE_WRAP_T] {
            gl.tex_parameteri(Gl::TEXTURE_2D, p, Gl::CLAMP_TO_EDGE as i32);
        }
        let fbo = gl
            .create_framebuffer()
            .ok_or_else(|| err("Не удалось создать карту теней"))?;
        gl.bind_framebuffer(Gl::FRAMEBUFFER, Some(&fbo));
        gl.framebuffer_texture_2d(
            Gl::FRAMEBUFFER,
            Gl::DEPTH_ATTACHMENT,
            Gl::TEXTURE_2D,
            Some(&shadow),
            0,
        );
        let draws = js_sys::Array::new();
        draws.push(&JsValue::from(Gl::NONE));
        gl.draw_buffers(&draws);
        gl.read_buffer(Gl::NONE);
        if gl.check_framebuffer_status(Gl::FRAMEBUFFER) != Gl::FRAMEBUFFER_COMPLETE {
            return Err(err("Карта теней не поддерживается устройством"));
        }
        gl.bind_framebuffer(Gl::FRAMEBUFFER, None);
        let pos = Vec3::from_array(scene.spawn.pos);
        let yaw = scene.spawn.yaw_deg.to_radians();
        gl.enable(Gl::DEPTH_TEST);
        gl.enable(Gl::CULL_FACE);
        gl.clear_color(0.008, 0.012, 0.016, 1.);
        Ok(Self {
            gl,
            canvas,
            main,
            depth,
            meshes,
            materials,
            textures,
            white,
            flat,
            lightmap,
            shadow,
            fbo,
            scene,
            pos,
            yaw,
            pitch: 0.,
            frames: 0,
        })
    }
    pub fn look(&mut self, dx: f32, dy: f32) {
        if dx.is_finite() && dy.is_finite() {
            self.yaw -= dx * 0.003;
            self.pitch = (self.pitch - dy * 0.003).clamp(-1.35, 1.35);
        }
    }
    pub fn frame(&mut self, dt: f32, forward: f32, strafe: f32, flashlight: bool, time: f32) {
        if !dt.is_finite() || !forward.is_finite() || !strafe.is_finite() {
            return;
        }
        move_camera(&mut self.pos, self.yaw, forward, strafe, dt, &self.scene);
        let gl = &self.gl;
        let width = self.canvas.width().max(1) as i32;
        let height = self.canvas.height().max(1) as i32;
        let dir = Vec3::new(
            -self.yaw.sin() * self.pitch.cos(),
            self.pitch.sin(),
            -self.yaw.cos() * self.pitch.cos(),
        );
        let eye = Vec3::new(self.pos.x, self.scene.eye_height, self.pos.z);
        let view = Mat4::look_at_rh(eye, eye + dir, Vec3::Y);
        let vp =
            Mat4::perspective_rh_gl(68_f32.to_radians(), width as f32 / height as f32, 0.08, 65.)
                * view;
        // Slight hand offset gives visible flashlight contact shadows even near the view axis.
        let light_pos =
            eye + Vec3::new(self.yaw.cos(), 0., -self.yaw.sin()) * 0.22 + Vec3::new(0., -0.16, 0.);
        let flash_dir = (dir + Vec3::new(0., -0.18, 0.)).normalize();
        let light_vp = Mat4::perspective_rh_gl(62_f32.to_radians(), 1., 0.08, 26.)
            * Mat4::look_at_rh(light_pos, light_pos + flash_dir, Vec3::Y);
        if flashlight {
            gl.bind_framebuffer(Gl::FRAMEBUFFER, Some(&self.fbo));
            gl.viewport(0, 0, 1024, 1024);
            gl.clear(Gl::DEPTH_BUFFER_BIT);
            gl.use_program(Some(&self.depth));
            mat(gl, &self.depth, "uLightVP", light_vp);
            gl.enable(Gl::POLYGON_OFFSET_FILL);
            gl.polygon_offset(1.5, 3.0);
            for m in &self.meshes {
                if self.materials[m.material].double_sided {
                    gl.disable(Gl::CULL_FACE);
                } else {
                    gl.enable(Gl::CULL_FACE);
                }
                mat(gl, &self.depth, "uModel", m.model);
                gl.bind_vertex_array(Some(&m.vao));
                gl.draw_elements_with_i32(Gl::TRIANGLES, m.count, Gl::UNSIGNED_INT, 0);
            }
            gl.disable(Gl::POLYGON_OFFSET_FILL);
        }
        gl.bind_framebuffer(Gl::FRAMEBUFFER, None);
        gl.viewport(0, 0, width, height);
        gl.clear(Gl::COLOR_BUFFER_BIT | Gl::DEPTH_BUFFER_BIT);
        gl.use_program(Some(&self.main));
        mat(gl, &self.main, "uVP", vp);
        mat(gl, &self.main, "uLightVP", light_vp);
        v3(gl, &self.main, "uEye", eye);
        v3(gl, &self.main, "uFlashPos", light_pos);
        v3(gl, &self.main, "uFlashDir", flash_dir);
        f1(gl, &self.main, "uFlash", if flashlight { 1. } else { 0. });
        f1(gl, &self.main, "uLightmapScale", self.scene.lightmap_scale);
        // Small analytic lamp accent; static transport, soft shadows and AO are in the bake.
        for i in 0..8 {
            if let Some(l) = self.scene.lights.get(i) {
                v3(
                    gl,
                    &self.main,
                    &format!("uLampPos[{i}]"),
                    Vec3::from_array(l.pos),
                );
                let flick = 1.
                    - l.flicker.clamp(0., 0.5) * (0.5 + 0.5 * (time * 17. + i as f32 * 4.).sin());
                v3(
                    gl,
                    &self.main,
                    &format!("uLampColor[{i}]"),
                    Vec3::from_array(l.color) * l.intensity * flick,
                );
                f1(
                    gl,
                    &self.main,
                    &format!("uLampRange[{i}]"),
                    l.range.max(0.1),
                );
            } else {
                v3(gl, &self.main, &format!("uLampColor[{i}]"), Vec3::ZERO);
                f1(gl, &self.main, &format!("uLampRange[{i}]"), 1.);
            }
        }
        for m in &self.meshes {
            let material = &self.materials[m.material];
            if material.double_sided {
                gl.disable(Gl::CULL_FACE);
            } else {
                gl.enable(Gl::CULL_FACE);
            }
            mat(gl, &self.main, "uModel", m.model);
            mat(
                gl,
                &self.main,
                "uNormalMatrix",
                m.model.inverse().transpose(),
            );
            gl.uniform4fv_with_f32_array(
                gl.get_uniform_location(&self.main, "uBaseFactor").as_ref(),
                &material.color,
            );
            v3(gl, &self.main, "uEmissive", material.emissive);
            f1(gl, &self.main, "uMetal", material.metal);
            f1(gl, &self.main, "uSpecular", material.specular);
            f1(gl, &self.main, "uRough", material.rough);
            f1(gl, &self.main, "uNormalScale", material.normal_scale);
            for (unit, name, t) in [
                (
                    0,
                    "uBase",
                    material
                        .base
                        .map(|i| &self.textures[i])
                        .unwrap_or(&self.white),
                ),
                (
                    1,
                    "uNormal",
                    material
                        .normal
                        .map(|i| &self.textures[i])
                        .unwrap_or(&self.flat),
                ),
                (
                    2,
                    "uMR",
                    material
                        .mr
                        .map(|i| &self.textures[i])
                        .unwrap_or(&self.white),
                ),
                (3, "uLightmap", &self.lightmap),
                (4, "uShadow", &self.shadow),
                (
                    5,
                    "uEmission",
                    material
                        .emission
                        .map(|i| &self.textures[i])
                        .unwrap_or(&self.white),
                ),
            ] {
                gl.active_texture(Gl::TEXTURE0 + unit);
                gl.bind_texture(Gl::TEXTURE_2D, Some(t));
                gl.uniform1i(
                    gl.get_uniform_location(&self.main, name).as_ref(),
                    unit as i32,
                );
            }
            gl.bind_vertex_array(Some(&m.vao));
            gl.draw_elements_with_i32(Gl::TRIANGLES, m.count, Gl::UNSIGNED_INT, 0);
        }
        self.frames += 1;
    }
    pub fn position(&self) -> Vec<f32> {
        self.pos.to_array().to_vec()
    }
    pub fn orientation(&self) -> Vec<f32> {
        vec![self.yaw, self.pitch]
    }
    pub fn frames(&self) -> u32 {
        self.frames
    }
    pub fn reset(&mut self) {
        self.pos = Vec3::from_array(self.scene.spawn.pos);
        self.yaw = self.scene.spawn.yaw_deg.to_radians();
        self.pitch = 0.;
    }
}
impl Drop for Renderer {
    fn drop(&mut self) {
        let gl = &self.gl;
        for m in &self.meshes {
            gl.delete_vertex_array(Some(&m.vao));
            gl.delete_buffer(Some(&m.vbo));
            gl.delete_buffer(Some(&m.ebo));
        }
        for t in &self.textures {
            gl.delete_texture(Some(t));
        }
        for t in [&self.white, &self.flat, &self.lightmap, &self.shadow] {
            gl.delete_texture(Some(t));
        }
        gl.delete_framebuffer(Some(&self.fbo));
        gl.delete_program(Some(&self.main));
        gl.delete_program(Some(&self.depth));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn scene() -> Scene {
        Scene {
            spawn: Spawn {
                pos: [0., 0., 0.],
                yaw_deg: 0.,
            },
            eye_height: 1.65,
            lightmap_scale: 1.,
            walkable: vec![[-2., -10., 2., 2.]],
            blockers: vec![[0.5, -2., 1., -1.]],
            lights: vec![],
        }
    }
    #[test]
    fn lamp_flicker_accepts_flags_or_strength() {
        let light: Light = serde_json::from_str(
            r#"{"pos":[0,2,0],"color":[1,1,1],"intensity":1,"range":4,"flicker":true}"#,
        )
        .unwrap();
        assert_eq!(light.flicker, 0.12);
        let light: Light = serde_json::from_str(
            r#"{"pos":[0,2,0],"color":[1,1,1],"intensity":1,"range":4,"flicker":0.08}"#,
        )
        .unwrap();
        assert_eq!(light.flicker, 0.08);
    }
    #[test]
    fn wall_and_blocker_clearance() {
        let s = scene();
        assert!(allowed(Vec3::ZERO, &s));
        assert!(!allowed(Vec3::new(1.9, 0., 0.), &s));
        assert!(!allowed(Vec3::new(0.4, 0., -1.5), &s));
    }
    #[test]
    fn movement_is_bounded_and_slides() {
        let s = scene();
        let mut p = Vec3::new(1.7, 0., 0.);
        for _ in 0..100 {
            move_camera(&mut p, 0., 1., 1., 0.05, &s);
        }
        assert!(p.x < 1.78);
        assert!(p.z < -1.);
        assert!(allowed(p, &s));
    }
    #[test]
    fn long_frame_does_not_teleport() {
        let s = scene();
        let mut p = Vec3::ZERO;
        move_camera(&mut p, 0., 1., 0., 500., &s);
        assert!((p.z + 0.1).abs() < 0.0001);
    }
    #[test]
    fn diagonal_speed_is_normalized() {
        let s = scene();
        let mut p = Vec3::ZERO;
        move_camera(&mut p, 0., 1., 1., 0.05, &s);
        assert!((p.length() - 0.1).abs() < 0.0001);
    }
}
