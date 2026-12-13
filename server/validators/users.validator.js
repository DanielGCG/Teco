const { z } = require('zod');
const { isHttpUrl, isHexColor } = require('../utils/sanitize');

// ==================== Validadores de Usuários ====================

const registerSchema = z.object({
    username: z.string()
        .min(1, "Username é obrigatório")
        .max(16, "Username deve ter no máximo 16 caracteres"),
    password: z.string().min(8, "Senha deve ter no mínimo 8 caracteres"),
    consent: z.boolean().optional(),
    email: z.string().email("E-mail inválido").min(1, "E-mail é obrigatório"),
    bio: z.string()
        .max(160, "Bio deve ter no máximo 160 caracteres")
        .optional()
});

const loginSchema = z.object({
    username: z.string()
        .min(1, "Username é obrigatório"),
    password: z.string().min(1, "Senha é obrigatória")
});

const safeUrlField = z.string()
    .refine(val => !val || isHttpUrl(val) || (val.startsWith('/') && !/['")]/.test(val)), "URL inválida")
    .optional().nullable().or(z.literal(''));

const hexColorField = z.string()
    .refine(val => !val || isHexColor(val), "Cor inválida (use #RRGGBB)")
    .optional().nullable().or(z.literal(''));

const updateProfileSchema = z.object({
    username: z.string().max(16).optional(),
    pronouns: z.string().max(50).optional().nullable().or(z.literal('')),
    bannerimage: safeUrlField,
    backgroundimage: safeUrlField,
    backgroundcolor: hexColorField,
    backgroundfill: z.enum(['cover', 'repeat', 'contain', '']).optional().nullable(),
    profileimage: safeUrlField,
    bio: z.string().max(300).optional().nullable().or(z.literal('')),
    listenbrainzusername: z.preprocess(val => Array.isArray(val) ? val[0] : val, z.string().max(64).optional().nullable().or(z.literal('')))
});

const updatePasswordSchema = z.object({
    currentPassword: z.string({
        required_error: "A senha atual é obrigatória.",
        invalid_type_error: "A senha atual deve ser um texto."
    }).min(1, "A senha atual não pode estar vazia."),
    newPassword: z.string({
        required_error: "A nova senha é obrigatória.",
        invalid_type_error: "A nova senha deve ser um texto."
    }).min(8, "Sua nova senha deve ter no mínimo 8 caracteres para sua segurança.")
});

const validateSessionSchema = z.object({
    cookie: z.string().optional()
});

const searchUsersSchema = z.object({
    q: z.string().optional(),
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(50).default(10)
});

module.exports = {
    registerSchema,
    loginSchema,
    updateProfileSchema,
    updatePasswordSchema,
    validateSessionSchema,
    searchUsersSchema
};
